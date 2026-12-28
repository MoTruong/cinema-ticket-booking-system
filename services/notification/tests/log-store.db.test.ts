import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDbClient } from '../src/db/client.js';
import { createKnexNotificationLogStore } from '../src/log-store.js';

const hasTestDatabase = Boolean(process.env.NOTIFICATION_TEST_DATABASE_URL?.trim());

describe.skipIf(!hasTestDatabase)('NotificationLogStore PostgreSQL integration', () => {
  let database: Knex;

  beforeAll(async () => {
    database = createDbClient('test', process.env);
    await database.migrate.latest();
  });

  beforeEach(async () => {
    await database('notification_logs').del();
  });

  afterAll(async () => {
    if (database) await database.destroy();
  });

  it('persists 128-character request_id without truncation and updates sent/failed states', async () => {
    const store = createKnexNotificationLogStore(database);
    const requestId128 = `req-${'a'.repeat(124)}`;

    const pendingSent = await store.createPending({
      requestId: requestId128,
      notificationType: 'booking_ticket',
      recipientEmail: 'guest@cinema.local',
      subject: 'Vé xem phim',
    });
    await store.markSent(pendingSent.id, '<msg-128@mailpit>');

    const sentRow = await database('notification_logs').where({ id: pendingSent.id }).first();
    expect(sentRow.request_id).toBe(requestId128);
    expect(sentRow.status).toBe('sent');
    expect(sentRow.provider_message_id).toBe('<msg-128@mailpit>');
    expect(sentRow.sent_at).not.toBeNull();

    const pendingFailed = await store.createPending({
      requestId: 'req-fail-001',
      notificationType: 'password_reset',
      recipientEmail: 'user@cinema.local',
      subject: 'Đặt lại mật khẩu',
    });
    await store.markFailed(pendingFailed.id, 'SMTP delivery failed');

    const failedRow = await database('notification_logs').where({ id: pendingFailed.id }).first();
    expect(failedRow.status).toBe('failed');
    expect(failedRow.error_message).toBe('SMTP delivery failed');
  });

  it('enforces PostgreSQL CHECK constraints on notification_type, status, and attempt_count', async () => {
    await expect(
      database('notification_logs').insert({
        event_id: randomUUID(),
        notification_type: 'unknown_type',
        recipient_email: 'user@cinema.local',
        subject: 'Invalid type',
        status: 'pending',
        attempt_count: 1,
      }),
    ).rejects.toThrow(/chk_notification_logs_type/);

    await expect(
      database('notification_logs').insert({
        event_id: randomUUID(),
        notification_type: 'email_verification',
        recipient_email: 'user@cinema.local',
        subject: 'Invalid status',
        status: 'queued',
        attempt_count: 1,
      }),
    ).rejects.toThrow(/chk_notification_logs_status/);

    await expect(
      database('notification_logs').insert({
        event_id: randomUUID(),
        notification_type: 'email_verification',
        recipient_email: 'user@cinema.local',
        subject: 'Negative attempt count',
        status: 'pending',
        attempt_count: -1,
      }),
    ).rejects.toThrow(/chk_notification_logs_attempt_count/);
  });
});
