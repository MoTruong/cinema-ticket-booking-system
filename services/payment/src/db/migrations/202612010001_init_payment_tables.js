/**
 * Migration 0001 (cinema_payment): payment_transactions and webhook_deliveries.
 * Strictly isolated from cinema_api (booking_id is a logical UUID reference, no FK).
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('payment_transactions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('booking_id').notNullable();
    table.string('booking_code', 16).notNullable();
    table.string('idempotency_key', 128).notNullable().unique();
    table.integer('amount_vnd').notNullable();
    table.string('currency', 3).notNullable().defaultTo('VND');
    table.string('provider', 30).notNullable().defaultTo('mock_gateway');
    table.string('status', 20).notNullable().defaultTo('pending');
    table.string('failure_reason', 255).nullable();
    table.string('return_url', 500).nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('paid_at', { useTz: true }).nullable();
    table.timestamp('refunded_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['booking_id'], 'idx_payment_transactions_booking_id');
    table.index(['status', 'expires_at'], 'idx_payment_transactions_status_expires');
  });

  await knex.raw(`
    ALTER TABLE payment_transactions
      ADD CONSTRAINT chk_payment_transactions_amount CHECK (amount_vnd > 0),
      ADD CONSTRAINT chk_payment_transactions_currency CHECK (currency = 'VND'),
      ADD CONSTRAINT chk_payment_transactions_provider CHECK (provider IN ('mock_gateway', 'mock_vnpay', 'mock_momo', 'mock_card')),
      ADD CONSTRAINT chk_payment_transactions_status CHECK (status IN ('pending', 'succeeded', 'failed', 'expired', 'refunded'));
    CREATE UNIQUE INDEX uq_payment_transactions_booking_succeeded
      ON payment_transactions (booking_id)
      WHERE status = 'succeeded';
  `);

  await knex.schema.createTable('webhook_deliveries', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('event_id').notNullable().unique().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('transaction_id')
      .notNullable()
      .references('id')
      .inTable('payment_transactions')
      .onDelete('CASCADE');
    table.string('event_type', 80).notNullable();
    table.string('target_url', 500).notNullable();
    table.jsonb('payload').notNullable();
    table.string('status', 20).notNullable().defaultTo('pending');
    table.smallint('attempt_count').notNullable().defaultTo(0);
    table.smallint('last_http_status').nullable();
    table.text('last_error').nullable();
    table.timestamp('next_retry_at', { useTz: true }).nullable();
    table.timestamp('delivered_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['transaction_id'], 'idx_webhook_deliveries_transaction_id');
  });

  await knex.raw(`
    ALTER TABLE webhook_deliveries
      ADD CONSTRAINT chk_webhook_deliveries_event_type CHECK (event_type IN ('payment.succeeded', 'payment.failed', 'payment.refunded')),
      ADD CONSTRAINT chk_webhook_deliveries_status CHECK (status IN ('pending', 'delivered', 'failed')),
      ADD CONSTRAINT chk_webhook_deliveries_attempt_count CHECK (attempt_count >= 0);
    CREATE INDEX idx_webhook_deliveries_retry
      ON webhook_deliveries (status, next_retry_at)
      WHERE status IN ('pending', 'failed');
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('webhook_deliveries');
  await knex.schema.dropTableIfExists('payment_transactions');
}
