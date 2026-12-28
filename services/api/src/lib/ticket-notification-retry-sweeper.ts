import type { Knex } from 'knex';
import type { Logger } from 'pino';
import type { NotificationClient } from './notification-client.js';
import {
  DEFAULT_TICKET_NOTIFICATION_RETRY_BATCH_SIZE,
  retryDueTicketNotifications,
  type TicketNotificationRetrySummary,
} from '../repositories/bookings.js';

export const DEFAULT_TICKET_NOTIFICATION_SWEEP_INTERVAL_MS = 30_000;
export const MAX_TICKET_NOTIFICATION_SWEEP_BATCHES_PER_TICK = 5;

export interface TicketNotificationRetrySweeperOptions {
  database: Knex;
  notificationClient: NotificationClient;
  logger: Logger;
  intervalMs?: number;
  batchSize?: number;
  now?: () => Date;
  runOnStart?: boolean;
}

export interface TicketNotificationRetrySweeper {
  runOnce: () => Promise<TicketNotificationRetrySummary>;
  stop: () => Promise<void>;
}

/**
 * Start a non-overlapping periodic sweeper that retries failed booking ticket QR email deliveries.
 */
export function startTicketNotificationRetrySweeper(
  options: TicketNotificationRetrySweeperOptions,
): TicketNotificationRetrySweeper {
  const intervalMs = options.intervalMs ?? DEFAULT_TICKET_NOTIFICATION_SWEEP_INTERVAL_MS;
  const batchSize = options.batchSize ?? DEFAULT_TICKET_NOTIFICATION_RETRY_BATCH_SIZE;
  const now = options.now ?? (() => new Date());

  let stopped = false;
  let inFlight: Promise<TicketNotificationRetrySummary> | null = null;

  const runOnce = (): Promise<TicketNotificationRetrySummary> => {
    if (inFlight) {
      return inFlight;
    }

    const work = (async (): Promise<TicketNotificationRetrySummary> => {
      let claimed = 0;
      let sent = 0;
      let failed = 0;

      try {
        for (let batch = 0; batch < MAX_TICKET_NOTIFICATION_SWEEP_BATCHES_PER_TICK; batch += 1) {
          if (stopped) {
            break;
          }
          const result = await retryDueTicketNotifications(options.database, {
            sendNotification: (payload, requestOptions) =>
              options.notificationClient.sendNotification(payload, requestOptions),
            now: now(),
            batchSize,
            shouldStop: () => stopped,
          });
          claimed += result.claimed;
          sent += result.sent;
          failed += result.failed;

          if (result.claimed < batchSize) {
            break;
          }
        }

        if (claimed > 0) {
          options.logger.info(
            { claimed, sent, failed },
            'Processed due booking ticket notification retries',
          );
        }

        return { claimed, sent, failed };
      } catch (err) {
        options.logger.error({ err }, 'Failed to process booking ticket notification retries');
        return { claimed: 0, sent: 0, failed: 0 };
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
