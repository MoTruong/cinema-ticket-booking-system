import { Writable } from 'node:stream';
import knex from 'knex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK,
  startBookingExpirationSweeper,
} from '../src/lib/booking-expiration-sweeper.js';
import { createLogger } from '../src/lib/logger.js';
import {
  DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE,
  expireOverduePendingBookings,
} from '../src/repositories/booking-expiration.js';

function createMockKnex(
  handler: (sql: string, values: unknown[]) => { rows?: unknown[] } | Promise<{ rows?: unknown[] }>,
) {
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const db = knex({
    client: 'pg',
    connection: { connectionString: 'postgres://mock:mock@127.0.0.1:5432/mock' },
    pool: { min: 0, max: 1 },
  });

  const client = db.client as unknown as {
    acquireConnection: () => Promise<{
      query: (
        cfg: { text: string; values?: unknown[] },
        cb: (
          err: Error | null,
          res?: { command: string; rows: unknown[]; rowCount: number },
        ) => void,
      ) => void;
    }>;
    releaseConnection: () => Promise<void>;
  };

  client.acquireConnection = async () => ({
    query(cfg, cb) {
      const values = cfg.values ?? [];
      queries.push({ text: cfg.text, values });
      Promise.resolve(handler(cfg.text, values))
        .then((res) => {
          const rows = res.rows ?? [];
          cb(null, { command: 'SELECT', rows, rowCount: rows.length });
        })
        .catch((err: unknown) => {
          cb(err instanceof Error ? err : new Error(String(err)));
        });
    },
  });
  client.releaseConnection = async () => {};

  return { db, queries };
}

function createCaptureLogger() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  const logger = createLogger({ level: 'info', destination });
  const entries = () =>
    chunks
      .join('')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { logger, entries };
}

describe('expireOverduePendingBookings', () => {
  it('uses FOR UPDATE SKIP LOCKED and LIMIT for global sweeps and parses counts', async () => {
    const fixedNow = new Date('2026-12-28T03:00:00.000Z');
    const { db, queries } = createMockKnex(() => ({
      rows: [{ expired_bookings: 2, released_seats: 5 }],
    }));

    try {
      const result = await expireOverduePendingBookings(db, { now: fixedNow });
      expect(result).toEqual({ expiredBookings: 2, releasedSeats: 5 });

      expect(queries).toHaveLength(1);
      const sql = queries[0]!.text;
      expect(sql).toContain('FROM bookings');
      expect(sql).toContain("status = 'pending_payment'");
      expect(sql).toContain('payment_expires_at IS NOT NULL');
      expect(sql).toContain('payment_expires_at <= $1');
      expect(sql).toContain('ORDER BY payment_expires_at ASC, id ASC LIMIT $2');
      expect(sql).toContain('FOR UPDATE SKIP LOCKED');
      expect(sql).toContain("SET status = 'expired'");
      expect(sql).toContain('UPDATE booking_seats AS bs');
      expect(queries[0]!.values).toEqual([
        fixedNow.toISOString(),
        DEFAULT_EXPIRED_BOOKING_SWEEP_BATCH_SIZE,
      ]);
    } finally {
      await db.destroy();
    }
  });

  it('uses FOR UPDATE without LIMIT when scoped to showtimeId and omits skipLocked when false', async () => {
    const fixedNow = new Date('2026-12-28T03:00:00.000Z');
    const showtimeId = '11111111-1111-4111-8111-111111111101';
    const { db, queries } = createMockKnex(() => ({
      rows: [{ expired_bookings: 1, released_seats: 2 }],
    }));

    try {
      const result = await expireOverduePendingBookings(db, {
        now: fixedNow,
        showtimeId,
        skipLocked: false,
      });
      expect(result).toEqual({ expiredBookings: 1, releasedSeats: 2 });

      const sql = queries[0]!.text;
      expect(sql).toContain('showtime_id = $2');
      expect(sql).not.toContain('LIMIT');
      expect(sql).toContain('FOR UPDATE');
      expect(sql).not.toContain('SKIP LOCKED');
      expect(queries[0]!.values).toEqual([fixedNow.toISOString(), showtimeId]);
    } finally {
      await db.destroy();
    }
  });

  it('scopes to bookingId without LIMIT and returns zeroes on empty rows', async () => {
    const fixedNow = new Date('2026-12-28T03:00:00.000Z');
    const bookingId = '22222222-2222-4222-8222-222222222202';
    const { db, queries } = createMockKnex(() => ({ rows: [] }));

    try {
      const result = await expireOverduePendingBookings(db, {
        now: fixedNow,
        bookingId,
        skipLocked: true,
      });
      expect(result).toEqual({ expiredBookings: 0, releasedSeats: 0 });

      const sql = queries[0]!.text;
      expect(sql).toContain('id = $2');
      expect(sql).not.toContain('LIMIT');
      expect(sql).toContain('FOR UPDATE SKIP LOCKED');
      expect(queries[0]!.values).toEqual([fixedNow.toISOString(), bookingId]);
    } finally {
      await db.destroy();
    }
  });
});

describe('startBookingExpirationSweeper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs on start and interval, logs only when bookings expire, and stops cleanly', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const { db } = createMockKnex(() => {
      calls += 1;
      if (calls === 1) {
        return { rows: [{ expired_bookings: 0, released_seats: 0 }] };
      }
      return { rows: [{ expired_bookings: 1, released_seats: 3 }] };
    });
    const { logger, entries } = createCaptureLogger();

    try {
      const sweeper = startBookingExpirationSweeper({
        database: db,
        logger,
        intervalMs: 1000,
        batchSize: 50,
        runOnStart: true,
      });

      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toBe(1);
      expect(entries()).toHaveLength(0);

      await vi.advanceTimersByTimeAsync(1000);
      expect(calls).toBe(2);
      const logs = entries();
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        expiredBookings: 1,
        releasedSeats: 3,
      });

      await sweeper.stop();
      await vi.advanceTimersByTimeAsync(3000);
      expect(calls).toBe(2);
    } finally {
      await db.destroy();
    }
  });

  it('drains up to MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK batches per tick', async () => {
    let calls = 0;
    const { db } = createMockKnex(() => {
      calls += 1;
      return { rows: [{ expired_bookings: 2, released_seats: 4 }] };
    });
    const { logger, entries } = createCaptureLogger();

    try {
      const sweeper = startBookingExpirationSweeper({
        database: db,
        logger,
        intervalMs: 60_000,
        batchSize: 2,
        runOnStart: false,
      });

      const result = await sweeper.runOnce();
      expect(calls).toBe(MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK);
      expect(result).toEqual({
        expiredBookings: 2 * MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK,
        releasedSeats: 4 * MAX_BOOKING_EXPIRATION_SWEEP_BATCHES_PER_TICK,
      });
      expect(entries()).toHaveLength(1);

      await sweeper.stop();
    } finally {
      await db.destroy();
    }
  });

  it('prevents overlapping runs and waits for in-flight sweep during stop()', async () => {
    let releaseQuery!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseQuery = resolve;
    });
    let calls = 0;
    const { db } = createMockKnex(async () => {
      calls += 1;
      await gate;
      return { rows: [{ expired_bookings: 1, released_seats: 1 }] };
    });
    const { logger } = createCaptureLogger();

    try {
      const sweeper = startBookingExpirationSweeper({
        database: db,
        logger,
        intervalMs: 60_000,
        runOnStart: false,
      });

      const p1 = sweeper.runOnce();
      const p2 = sweeper.runOnce();
      expect(p1).toBe(p2);

      let stopped = false;
      const stopPromise = sweeper.stop().then(() => {
        stopped = true;
      });
      await Promise.resolve();
      expect(stopped).toBe(false);

      releaseQuery();
      await stopPromise;
      expect(stopped).toBe(true);
      expect(calls).toBe(1);
    } finally {
      await db.destroy();
    }
  });

  it('catches DB errors without crashing and returns zeroes', async () => {
    const { db } = createMockKnex(() => {
      throw new Error('DB temporarily unavailable');
    });
    const { logger, entries } = createCaptureLogger();

    try {
      const sweeper = startBookingExpirationSweeper({
        database: db,
        logger,
        intervalMs: 60_000,
        runOnStart: false,
      });

      const result = await sweeper.runOnce();
      expect(result).toEqual({ expiredBookings: 0, releasedSeats: 0 });
      const logs = entries();
      expect(logs).toHaveLength(1);
      expect(logs[0]?.msg).toBe('Failed to expire overdue pending_payment bookings');

      await sweeper.stop();
    } finally {
      await db.destroy();
    }
  });
});
