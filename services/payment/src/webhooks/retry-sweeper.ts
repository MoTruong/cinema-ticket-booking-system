import type { Logger } from 'pino';
import {
  DEFAULT_WEBHOOK_RETRY_BATCH_SIZE,
  type WebhookDispatcher,
  type WebhookRetryBatchResult,
} from './dispatcher.js';

export const MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK = 10;

export interface WebhookRetrySweepSummary {
  claimed: number;
  delivered: number;
  failed: number;
}

export interface WebhookRetrySweeperOptions {
  dispatcher: Pick<WebhookDispatcher, 'retryDueDeliveries'>;
  logger: Logger;
  intervalMs?: number;
  batchSize?: number;
  now?: () => Date;
  runOnStart?: boolean;
}

export interface WebhookRetrySweeper {
  runOnce: () => Promise<WebhookRetrySweepSummary>;
  stop: () => Promise<void>;
}

/**
 * Start a non-overlapping periodic sweeper that retries due webhook deliveries.
 */
export function startWebhookRetrySweeper(options: WebhookRetrySweeperOptions): WebhookRetrySweeper {
  const intervalMs = options.intervalMs ?? 10_000;
  const batchSize = options.batchSize ?? DEFAULT_WEBHOOK_RETRY_BATCH_SIZE;
  const now = options.now ?? (() => new Date());

  let stopped = false;
  let inFlight: Promise<WebhookRetrySweepSummary> | null = null;

  const runOnce = (): Promise<WebhookRetrySweepSummary> => {
    if (inFlight) {
      return inFlight;
    }

    const work = (async (): Promise<WebhookRetrySweepSummary> => {
      let claimed = 0;
      let delivered = 0;
      let failed = 0;

      try {
        for (let batch = 0; batch < MAX_WEBHOOK_RETRY_SWEEP_BATCHES_PER_TICK; batch += 1) {
          if (stopped) {
            break;
          }
          const result: WebhookRetryBatchResult = await options.dispatcher.retryDueDeliveries({
            now: now(),
            batchSize,
          });
          claimed += result.claimed;
          delivered += result.delivered;
          failed += result.failed;

          if (result.claimed < batchSize) {
            break;
          }
        }

        if (claimed > 0) {
          options.logger.info(
            { claimed, delivered, failed },
            'Processed due payment webhook retries',
          );
        }

        return { claimed, delivered, failed };
      } catch (err) {
        options.logger.error({ err }, 'Failed to process payment webhook retries');
        return { claimed: 0, delivered: 0, failed: 0 };
      }
    })();

    inFlight = work.finally(() => {
      inFlight = null;
    });

    return inFlight;
  };

  const timer = setInterval(() => {
    if (!stopped) {
      void runOnce();
    }
  }, intervalMs);
  timer.unref?.();

  if (options.runOnStart !== false) {
    void runOnce();
  }

  const stop = async (): Promise<void> => {
    stopped = true;
    clearInterval(timer);
    if (inFlight) {
      await inFlight;
    }
  };

  return { runOnce, stop };
}
