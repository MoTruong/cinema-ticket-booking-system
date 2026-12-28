import { Writable } from 'node:stream';
import knex from 'knex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logger.js';
import {
  MAX_PAYMENT_EXPIRATION_SWEEP_BATCHES_PER_TICK,
  startPaymentExpirationSweeper,
} from '../src/payments/expiration-sweeper.js';
import {
  DEFAULT_EXPIRED_PAYMENT_SWEEP_BATCH_SIZE,
  PaymentRepository,
} from '../src/payments/repository.js';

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

describe('PaymentRepository.expireOverduePending', () => {
  it('expires overdue pending payment_transactions with FOR UPDATE SKIP LOCKED and LIMIT', async () => {
    const fixedNow = new Date('2026-12-28T03:00:00.000Z');
    const { db, queries } = createMockKnex(() => ({
      rows: [{ expired_count: 3 }],
    }));

    try {
      const repo = new PaymentRepository(db, 'test-secret-0123456789012345678901');
      const count = await repo.expireOverduePending({ now: fixedNow });
      expect(count).toBe(3);

      expect(queries).toHaveLength(1);
      const sql = queries[0]!.text;
      expect(sql).toContain('FROM payment_transactions');
      expect(sql).toContain("status = 'pending'");
      expect(sql).toContain('expires_at <= $1');
      expect(sql).toContain('ORDER BY expires_at ASC, id ASC');
      expect(sql).toContain('LIMIT $2');
      expect(sql).toContain('FOR UPDATE SKIP LOCKED');
      expect(sql).toContain("SET status = 'expired'");
      expect(sql).toContain('completed_at = COALESCE(pt.completed_at, NOW())');
      expect(queries[0]!.values).toEqual([
        fixedNow.toISOString(),
        DEFAULT_EXPIRED_PAYMENT_SWEEP_BATCH_SIZE,
      ]);
    } finally {
      await db.destroy();
    }
  });

  it('returns 0 when no rows are returned', async () => {
    const { db } = createMockKnex(() => ({ rows: [] }));
    try {
      const repo = new PaymentRepository(db, 'test-secret-0123456789012345678901');
      expect(await repo.expireOverduePending()).toBe(0);
    } finally {
      await db.destroy();
    }
  });
});

describe('startPaymentExpirationSweeper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ticks on start and interval, logs only when rows expire, and stops cleanly', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const repository = {
      expireOverduePending: vi.fn(async () => {
        calls += 1;
        return calls === 1 ? 0 : 2;
      }),
    };
    const { logger, entries } = createCaptureLogger();

    const sweeper = startPaymentExpirationSweeper({
      repository,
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
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toMatchObject({ expiredPayments: 2 });

    await sweeper.stop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toBe(2);
  });

  it('drains batches up to MAX_PAYMENT_EXPIRATION_SWEEP_BATCHES_PER_TICK', async () => {
    const repository = {
      expireOverduePending: vi.fn(async () => 2),
    };
    const { logger, entries } = createCaptureLogger();

    const sweeper = startPaymentExpirationSweeper({
      repository,
      logger,
      intervalMs: 60_000,
      batchSize: 2,
      runOnStart: false,
    });

    const total = await sweeper.runOnce();
    expect(repository.expireOverduePending).toHaveBeenCalledTimes(
      MAX_PAYMENT_EXPIRATION_SWEEP_BATCHES_PER_TICK,
    );
    expect(total).toBe(2 * MAX_PAYMENT_EXPIRATION_SWEEP_BATCHES_PER_TICK);
    expect(entries()).toHaveLength(1);

    await sweeper.stop();
  });

  it('guards against overlapping sweeps and awaits in-flight run on stop()', async () => {
    let release!: () => void;
    const repository = {
      expireOverduePending: vi.fn(
        async () =>
          new Promise<number>((resolve) => {
            release = () => resolve(1);
          }),
      ),
    };
    const { logger } = createCaptureLogger();

    const sweeper = startPaymentExpirationSweeper({
      repository,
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

    release();
    await stopPromise;
    expect(stopped).toBe(true);
    expect(repository.expireOverduePending).toHaveBeenCalledTimes(1);
  });

  it('catches errors without crashing and returns 0', async () => {
    const repository = {
      expireOverduePending: vi.fn(async () => {
        throw new Error('DB down');
      }),
    };
    const { logger, entries } = createCaptureLogger();

    const sweeper = startPaymentExpirationSweeper({
      repository,
      logger,
      intervalMs: 60_000,
      runOnStart: false,
    });

    expect(await sweeper.runOnce()).toBe(0);
    expect(entries()).toHaveLength(1);
    expect(entries()[0]?.msg).toBe('Failed to expire overdue pending payment transactions');

    await sweeper.stop();
  });
});
