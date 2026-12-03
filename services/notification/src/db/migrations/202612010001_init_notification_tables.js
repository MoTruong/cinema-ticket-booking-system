/**
 * Migration 0001 (cinema_notification): notification_logs.
 * Strictly isolated from cinema_api (reference_id is a logical UUID reference, no FK).
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('notification_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('event_id').notNullable().unique();
    table.string('request_id', 64).nullable();
    table.string('notification_type', 40).notNullable();
    table.string('recipient_email', 255).notNullable();
    table.string('subject', 255).notNullable();
    table.uuid('reference_id').nullable();
    table.string('status', 20).notNullable().defaultTo('pending');
    table.smallint('attempt_count').notNullable().defaultTo(0);
    table.string('provider_message_id', 255).nullable();
    table.text('error_message').nullable();
    table.timestamp('sent_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE notification_logs
      ADD CONSTRAINT chk_notification_logs_type CHECK (
        notification_type IN ('email_verification', 'password_reset', 'booking_ticket', 'booking_cancelled')
      ),
      ADD CONSTRAINT chk_notification_logs_status CHECK (
        status IN ('pending', 'sent', 'failed')
      ),
      ADD CONSTRAINT chk_notification_logs_attempt_count CHECK (attempt_count >= 0);
    CREATE INDEX idx_notification_logs_reference ON notification_logs (reference_id, created_at DESC);
    CREATE INDEX idx_notification_logs_status_created ON notification_logs (status, created_at DESC);
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('notification_logs');
}
