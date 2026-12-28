/**
 * Migration 0009 (cinema_api): add booking_notification_outbox table for retrying
 * failed ticket QR email deliveries after payment confirmation webhooks.
 * Strictly isolated inside cinema_api.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('booking_notification_outbox', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('booking_id')
      .notNullable()
      .unique()
      .references('id')
      .inTable('bookings')
      .onDelete('CASCADE');
    table.uuid('event_id').notNullable();
    table.string('booking_code', 16).notNullable();
    table.string('recipient_email', 255).notNullable();
    table.string('recipient_name', 150).notNullable();
    table.jsonb('payload').notNullable();
    table.string('status', 20).notNullable().defaultTo('pending');
    table.smallint('attempts').notNullable().defaultTo(1);
    table.timestamp('next_retry_at', { useTz: true }).nullable();
    table.text('last_error').nullable();
    table.timestamp('sent_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE booking_notification_outbox
      ADD CONSTRAINT chk_booking_notification_outbox_status CHECK (status IN ('pending', 'sent', 'failed')),
      ADD CONSTRAINT chk_booking_notification_outbox_attempts CHECK (attempts >= 0);
    CREATE INDEX idx_booking_notification_outbox_retry
      ON booking_notification_outbox (next_retry_at)
      WHERE status = 'pending';
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('booking_notification_outbox');
}
