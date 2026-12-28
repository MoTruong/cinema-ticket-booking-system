import type { Knex } from 'knex';
import type { Logger } from 'pino';
import {
  DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE,
  expireOverduePendingBookings,
  type ExpirePendingBookingsResult,
} from '../repositories/booking-expiration.js';

export const DEFAULT_BOOKING_EXPIRATION_SWEEP_BATCH_SIZE = DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE;
export const MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK = 10;

export interface BookingExpirationSweeperOptions {
  database: Knex;
  logger: Logger;
  intervalMs?: number;
  batchSize?: number;
  now?: () => Date;
  runOnStart?: boolean;
}

export interface BookingExpirationSweeper {
  runOnce: () => Promise<ExpirePendingBookingsResult>;
  stop: () => Promise<void>;
}

/**
 * Start a non-overlapping periodic sweeper that expires overdue pending_payment bookings and releases seats.
 */
export function startBookingExpirationSweeper(
  options: BookingExpirationSweeperOptions,
): BookingExpirationSweeper {
  const intervalMs = options.intervalMs ?? 30_000;
  const batchSize = options.batchSize ?? DEFAULT_BOOKING_EXPIRATION_SWEEP_BATCH_SIZE;
  const now = options.now ?? (() => new Date());

  let stopped = false;
  let inFlight: Promise<ExpirePendingBookingsResult> | null = null;

  const runOnce = (): Promise<ExpirePendingBookingsResult> => {
    if (inFlight) {
      return inFlight;
    }

    const work = (async (): Promise<ExpirePendingBookingsResult> => {
      let totalExpiredBookings = 0;
      let totalReleasedSeats = 0;

      try {
        for (let batch = 0; batch < MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK; batch += 1) {
          if (stopped) {
            break;
          }
          const result = await expireOverduePendingBookings(options.database, {
            now: now(),
            batchSize,
            skipLocked: true,
          });
          totalExpiredBookings += result.expiredBookings;
          totalReleasedSeats += result.releasedSeats;

          if (result.expiredBookings < batchSize) {
            break;
          }
        }

        if (totalExpiredBookings > 0) {
          options.logger.info(
            {
              expiredBookings: totalExpiredBookings,
              releasedSeats: totalReleasedSeats,
            },
            'Expired overdue pending_payment bookings and released seats',
          );
        }

        return {
          expiredBookings: totalExpiredBookings,
          releasedSeats: totalReleasedSeats,
        };
      } catch (err) {
        options.logger.error({ err }, 'Failed to expire overdue pending_payment bookings');
        return {
          expiredBookings: 0,
          releasedSeats: 0,
        };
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
