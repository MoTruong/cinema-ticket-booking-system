import type { Knex } from 'knex';

export const DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE = 100;

export interface ExpirePendingBookingsResult {
  expiredBookings: number;
  releasedSeats: number;
}

export interface ExpireOverduePendingBookingsOptions {
  now?: Date;
  showtimeId?: string;
  bookingId?: string;
  batchSize?: number;
  skipLocked?: boolean;
}

interface ExpireCountsRow {
  expired_bookings?: number | string;
  released_seats?: number | string;
}

/**
 * Atomically transition overdue pending_payment bookings and their booking_seats to expired.
 * Locks bookings rows before updating booking_seats to match the global lock order.
 */
export async function expireOverduePendingBookings(
  db: Knex | Knex.Transaction,
  options: ExpireOverduePendingBookingsOptions = {},
): Promise<ExpirePendingBookingsResult> {
  const nowIso = (options.now ?? new Date()).toISOString();
  const isScoped = options.showtimeId !== undefined || options.bookingId !== undefined;
  const conditions = [
    "status = 'pending_payment'",
    'payment_expires_at IS NOT NULL',
    'payment_expires_at <= ?',
  ];
  const bindings: Array<string | number> = [nowIso];

  if (options.showtimeId !== undefined) {
    conditions.push('showtime_id = ?');
    bindings.push(options.showtimeId);
  }
  if (options.bookingId !== undefined) {
    conditions.push('id = ?');
    bindings.push(options.bookingId);
  }

  let orderAndLimitSql = 'ORDER BY id ASC';
  if (!isScoped) {
    const batchSize = options.batchSize ?? DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE;
    orderAndLimitSql = 'ORDER BY payment_expires_at ASC, id ASC LIMIT ?';
    bindings.push(batchSize);
  }

  const lockSql = options.skipLocked === false ? 'FOR UPDATE' : 'FOR UPDATE SKIP LOCKED';

  const result = await db.raw<{ rows?: ExpireCountsRow[] }>(
    `
      WITH overdue_bookings AS (
        SELECT id
        FROM bookings
        WHERE ${conditions.join(' AND ')}
        ${orderAndLimitSql}
        ${lockSql}
      ),
      updated_bookings AS (
        UPDATE bookings AS b
        SET status = 'expired',
            updated_at = NOW()
        FROM overdue_bookings AS ob
        WHERE b.id = ob.id
          AND b.status = 'pending_payment'
        RETURNING b.id
      ),
      updated_seats AS (
        UPDATE booking_seats AS bs
        SET status = 'expired'
        FROM updated_bookings AS ub
        WHERE bs.booking_id = ub.id
          AND bs.status = 'pending_payment'
        RETURNING bs.id
      )
      SELECT
        (SELECT COUNT(*)::int FROM updated_bookings) AS expired_bookings,
        (SELECT COUNT(*)::int FROM updated_seats) AS released_seats
    `,
    bindings,
  );

  const row = result.rows?.[0];
  return {
    expiredBookings: Number(row?.expired_bookings ?? 0),
    releasedSeats: Number(row?.released_seats ?? 0),
  };
}
