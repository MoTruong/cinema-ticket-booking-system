import { Writable } from 'node:stream';
import knex from 'knex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/lib/logger.js';
import {
  MAX_TICKET_NOTIFICATION_SWEEP_BATCHES_PER_TICK,
  startTicketNotificationRetrySweeper,
} from '../src/lib/ticket-notification-retry-sweeper.js';
import { retryDueTicketNotifications } from '../src/repositories/bookings.js';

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
  return { logger, chunks };
}

describe('retryDueTicketNotifications', () => {
  it('claims due rows with FOR UPDATE SKIP LOCKED and marks sent on success', async () => {
    const fixedNow = new Date('2026-12-28T10:00:00.000Z');
    const outboxId = '11111111-1111-4111-8111-111111111101';
    const { db, queries } = createMockKnex((sql) => {
      if (sql.toLowerCase().includes('for update skip locked')) {
        return {
          rows: [
            {
              id: outboxId,
              booking_id: '22222222-2222-4222-8222-222222222202',
              event_id: '33333333-3333-4333-8333-333333333303',
              booking_code: 'CNM-RTRY01',
              recipient_email: 'guest@example.com',
              recipient_name: 'Guest User',
              payload: { movieTitle: 'Test Movie', ticketQrCodes: ['TKT-ABC'] },
              attempts: 1,
            },
          ],
        };
      }
      return { rows: [] };
    });
    const sendNotification = vi.fn(async () => ({
      notificationId: '44444444-4444-4444-8444-444444444404',
      status: 'sent' as const,
    }));

    try {
      const summary = await retryDueTicketNotifications(db, {
        sendNotification,
        now: fixedNow,
        batchSize: 5,
      });
      expect(summary).toEqual({ claimed: 1, sent: 1, failed: 0 });
      expect(sendNotification).toHaveBeenCalledWith(
        {
          type: 'booking_ticket',
          recipientEmail: 'guest@example.com',
          recipientName: 'Guest User',
          bookingCode: 'CNM-RTRY01',
          payload: { movieTitle: 'Test Movie', ticketQrCodes: ['TKT-ABC'] },
        },
        { requestId: `ticket-retry-${outboxId}` },
      );

      const claimSql = queries[0]!.text.toLowerCase();
      expect(claimSql).toContain('from booking_notification_outbox');
      expect(claimSql).toContain('for update skip locked');

      const updateQuery = queries.find((q) =>
        q.text.toLowerCase().startsWith('update "booking_notification_outbox"'),
      );
      expect(updateQuery?.values).toEqual(expect.arrayContaining(['sent', 2, outboxId]));
    } finally {
      await db.destroy();
    }
  });

  it('schedules exponential backoff on transient failures and marks failed when maxAttempts exhausted', async () => {
    const fixedNow = new Date('2026-12-28T10:00:00.000Z');
    const row1 = {
      id: '11111111-1111-4111-8111-111111111111',
      booking_id: '22222222-2222-4222-8222-222222222211',
      event_id: '33333333-3333-4333-8333-333333333311',
      booking_code: 'CNM-BKOFF1',
      recipient_email: 'a@example.com',
      recipient_name: 'A',
      payload: '{}',
      attempts: 2,
    };
    const row2 = {
      id: '11111111-1111-4111-8111-111111111112',
      booking_id: '22222222-2222-4222-8222-222222222212',
      event_id: '33333333-3333-4333-8333-333333333312',
      booking_code: 'CNM-EXHST2',
      recipient_email: 'b@example.com',
      recipient_name: 'B',
      payload: '{}',
      attempts: 4,
    };
    const { db, queries } = createMockKnex((sql) =>
      sql.toLowerCase().includes('for update skip locked') ? { rows: [row1, row2] } : { rows: [] },
    );

    try {
      const summary = await retryDueTicketNotifications(db, {
        sendNotification: vi.fn(async () => {
          throw new Error('Notification service unavailable');
        }),
        now: fixedNow,
        maxAttempts: 5,
        baseDelayMs: 30_000,
        maxDelayMs: 300_000,
      });

      expect(summary).toEqual({ claimed: 2, sent: 0, failed: 2 });
      const updates = queries.filter((q) =>
        q.text.toLowerCase().startsWith('update "booking_notification_outbox"'),
      );
      expect(updates).toHaveLength(2);
      // attempts becomes 3 -> delay = 30s * 2^(3-1) = 120s
      expect(updates[0]?.values).toEqual(
        expect.arrayContaining([
          'pending',
          3,
          new Date(fixedNow.getTime() + 120_000).toISOString(),
        ]),
      );
      // attempts becomes 5 >= maxAttempts -> status 'failed', next_retry_at null
      expect(updates[1]?.values).toEqual(expect.arrayContaining(['failed', 5, null]));
    } finally {
      await db.destroy();
    }
  });

  it('stops processing remaining claimed rows when shouldStop returns true', async () => {
    let stop = false;
    const { db } = createMockKnex((sql) =>
      sql.toLowerCase().includes('for update skip locked')
        ? {
            rows: [
              {
                id: '11111111-1111-4111-8111-111111111121',
                booking_id: '22222222-2222-4222-8222-222222222221',
                event_id: '33333333-3333-4333-8333-333333333321',
                booking_code: 'CNM-STOP01',
                recipient_email: 'a@example.com',
                recipient_name: 'A',
                payload: {},
                attempts: 1,
              },
              {
                id: '11111111-1111-4111-8111-111111111122',
                booking_id: '22222222-2222-4222-8222-222222222222',
                event_id: '33333333-3333-4333-8333-333333333322',
                booking_code: 'CNM-STOP02',
                recipient_email: 'b@example.com',
                recipient_name: 'B',
                payload: {},
                attempts: 1,
              },
            ],
          }
        : { rows: [] },
    );
    const sendNotification = vi.fn(async () => {
      stop = true;
      return { notificationId: 'id', status: 'sent' as const };
    });

    try {
      const summary = await retryDueTicketNotifications(db, {
        sendNotification,
        shouldStop: () => stop,
      });
      expect(summary).toEqual({ claimed: 2, sent: 1, failed: 0 });
      expect(sendNotification).toHaveBeenCalledTimes(1);
    } finally {
      await db.destroy();
    }
  });
});

describe('startTicketNotificationRetrySweeper', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('prevents overlapping ticks, drains bounded batches, and waits for in-flight run on stop()', async () => {
    let calls = 0;
    const { db } = createMockKnex((sql) => {
      if (sql.toLowerCase().includes('for update skip locked')) {
        calls += 1;
        return {
          rows: [
            {
              id: `11111111-1111-4111-8111-11111111113${calls}`,
              booking_id: `22222222-2222-4222-8222-22222222223${calls}`,
              event_id: `33333333-3333-4333-8333-33333333333${calls}`,
              booking_code: `CNM-SWP0${calls}`,
              recipient_email: 'a@example.com',
              recipient_name: 'A',
              payload: {},
              attempts: 1,
            },
          ],
        };
      }
      return { rows: [] };
    });
    const { logger } = createCaptureLogger();
    const notificationClient = {
      sendNotification: vi.fn(async () => ({
        notificationId: '44444444-4444-4444-8444-444444444404',
        status: 'sent' as const,
      })),
    };

    try {
      const sweeper = startTicketNotificationRetrySweeper({
        database: db,
        notificationClient,
        logger,
        intervalMs: 60_000,
        batchSize: 1,
        runOnStart: false,
      });

      const p1 = sweeper.runOnce();
      const p2 = sweeper.runOnce();
      expect(p1).toBe(p2);

      const summary = await p1;
      expect(calls).toBe(MAX_TICKET_NOTIFICATION_SWEEP_BATCHES_PER_TICK);
      expect(summary).toEqual({
        claimed: MAX_TICKET_NOTIFICATION_SWEEP_BATCHES_PER_TICK,
        sent: MAX_TICKET_NOTIFICATION_SWEEP_BATCHES_PER_TICK,
        failed: 0,
      });

      await sweeper.stop();
    } finally {
      await db.destroy();
    }
  });
});
