import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import { createKnexNotificationLogStore } from '../src/log-store.js';

function createMockKnexLogDb() {
  const inserts: Array<Record<string, unknown>> = [];
  const updates: Array<{ where: Record<string, unknown>; values: Record<string, unknown> }> = [];

  const database = vi.fn((_table: string) => ({
    insert(row: Record<string, unknown>) {
      inserts.push(row);
      return {
        returning: vi.fn().mockResolvedValue([{ id: 'log-id-001' }]),
      };
    },
    where(condition: Record<string, unknown>) {
      return {
        update(values: Record<string, unknown>) {
          updates.push({ where: condition, values });
          return Promise.resolve(1);
        },
      };
    },
  })) as unknown as Knex;

  return { database, inserts, updates };
}

describe('createKnexNotificationLogStore', () => {
  it('preserves requestId up to 128 characters without truncating at 64', async () => {
    const { database, inserts } = createMockKnexLogDb();
    const store = createKnexNotificationLogStore(database);

    const id96 = 'req-'.padEnd(96, 'a');
    await store.createPending({
      requestId: id96,
      notificationType: 'booking_ticket',
      recipientEmail: 'guest@cinema.local',
      subject: 'Vé xem phim',
    });
    expect(inserts[0]?.request_id).toBe(id96);
    expect((inserts[0]?.request_id as string).length).toBe(96);

    const id128 = 'r'.repeat(128);
    await store.createPending({
      requestId: id128,
      notificationType: 'email_verification',
      recipientEmail: 'user@cinema.local',
      subject: 'Xác thực tài khoản',
    });
    expect(inserts[1]?.request_id).toBe(id128);
    expect((inserts[1]?.request_id as string).length).toBe(128);

    const over128 = 'x'.repeat(160);
    await store.createPending({
      requestId: over128,
      notificationType: 'password_reset',
      recipientEmail: 'user@cinema.local',
      subject: 'Đặt lại mật khẩu',
    });
    expect((inserts[2]?.request_id as string).length).toBe(128);
  });

  it('stores null request_id when omitted or empty and updates sent/failed states', async () => {
    const { database, inserts, updates } = createMockKnexLogDb();
    const store = createKnexNotificationLogStore(database);

    await store.createPending({
      requestId: '',
      notificationType: 'booking_cancelled',
      recipientEmail: 'guest@cinema.local',
      subject: 'Hủy vé',
    });
    expect(inserts[0]?.request_id).toBeNull();

    await store.markSent('log-id-001', '<msg-123@mailpit>');
    expect(updates[0]).toMatchObject({
      where: { id: 'log-id-001' },
      values: { status: 'sent', provider_message_id: '<msg-123@mailpit>' },
    });

    await store.markFailed('log-id-001', 'SMTP delivery failed');
    expect(updates[1]).toMatchObject({
      where: { id: 'log-id-001' },
      values: { status: 'failed', error_message: 'SMTP delivery failed' },
    });
  });
});
