import type { Logger } from 'pino';
import { DEFAULT_EXPIRED_PAYMENT_SWEEP_BATCH_SIZE, type PaymentRepository } from './repository.js';

export const DEFAULT_PAYMENT_EXPIRATION_SWEEP_BATCH_SIZE = DEFAULT_EXPIRED_PAYMENT_SWEEP_BATCH_SIZE;
export const MAX_PAYMENT_EXPIRATION_SWEEP_BATCHES_PER_TICK = 10;

export interface PaymentExpirationSweeperOptions {
  repository: Pick<PaymentRepository, 'expireOverduePending'>;
  logger: Logger;
  intervalMs?: number;
  batchSize?: number;
  now?: () => Date;
  runOnStart?: boolean;
}

export interface PaymentExpirationSweeper {
  runOnce: () => Promise<number>;
  stop: () => Promise<void>;
}

/**
 * Start a non-overlapping periodic sweeper that marks overdue pending payment transactions expired.
 */
export function startPaymentExpirationSweeper(
  options: PaymentExpirationSweeperOptions,
): PaymentExpirationSweeper {
  const intervalMs = options.intervalMs ?? 30_000;
  const batchSize = options.batchSize ?? DEFAULT_PAYMENT_EXPIRATION_SWEEP_BATCH_SIZE;
  const now = options.now ?? (() => new Date());

  let stopped = false;
  let inFlight: Promise<number> | null = null;

  const runOnce = (): Promise<number> => {
    if (inFlight) {
      return inFlight;
    }

    const work = (async (): Promise<number> => {
      let totalExpired = 0;

      try {
        for (let batch = 0; batch < MAX_PAYMENT_EXPIRATION_SWEEP_BATCHES_PER_TICK; batch += 1) {
          if (stopped) {
            break;
          }
          const expiredCount = await options.repository.expireOverduePending({
            now: now(),
            batchSize,
          });
          totalExpired += expiredCount;

          if (expiredCount < batchSize) {
            break;
          }
        }

        if (totalExpired > 0) {
          options.logger.info(
            { expiredPayments: totalExpired },
            'Expired overdue pending payment transactions',
          );
        }

        return totalExpired;
      } catch (err) {
        options.logger.error({ err }, 'Failed to expire overdue pending payment transactions');
        return 0;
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
