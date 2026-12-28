import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { NotificationType } from './templates.js';

export interface CreatePendingLogInput {
  requestId?: string | undefined;
  notificationType: NotificationType;
  recipientEmail: string;
  subject: string;
  referenceId?: string | undefined;
}

export interface NotificationLogStore {
  createPending(input: CreatePendingLogInput): Promise<{ id: string }>;
  markSent(id: string, providerMessageId: string): Promise<void>;
  markFailed(id: string, errorMessage: string): Promise<void>;
}

interface IdRow {
  id: string;
}

export function createKnexNotificationLogStore(database: Knex): NotificationLogStore {
  return {
    async createPending(input: CreatePendingLogInput): Promise<{ id: string }> {
      const rows = await database('notification_logs')
        .insert({
          event_id: randomUUID(),
          request_id: input.requestId ? input.requestId.slice(0, 128) : null,
          notification_type: input.notificationType,
          recipient_email: input.recipientEmail.slice(0, 255),
          subject: input.subject.slice(0, 255),
          reference_id: input.referenceId ?? null,
          status: 'pending',
          attempt_count: 1,
        })
        .returning<IdRow[]>(['id']);
      const inserted = rows[0];
      if (!inserted?.id) {
        throw new Error('Failed to create notification log row');
      }
      return { id: inserted.id };
    },

    async markSent(id: string, providerMessageId: string): Promise<void> {
      const now = new Date();
      await database('notification_logs')
        .where({ id })
        .update({
          status: 'sent',
          provider_message_id: providerMessageId.slice(0, 255),
          sent_at: now,
          updated_at: now,
        });
    },

    async markFailed(id: string, errorMessage: string): Promise<void> {
      await database('notification_logs')
        .where({ id })
        .update({
          status: 'failed',
          error_message: errorMessage.slice(0, 1000),
          updated_at: new Date(),
        });
    },
  };
}
