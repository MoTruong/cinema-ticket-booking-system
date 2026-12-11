/**
 * Add the browser checkout capability and cancellation state required by S2-08.
 * This is additive because migration 0001 may already be applied in shared environments.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.string('checkout_token_hash', 64).nullable();
    table.string('request_fingerprint', 64).nullable();
    table.string('request_id', 128).nullable();
    table.timestamp('completed_at', { useTz: true }).nullable();
  });

  await knex.raw(`
    ALTER TABLE payment_transactions
      DROP CONSTRAINT chk_payment_transactions_status,
      ADD CONSTRAINT chk_payment_transactions_status
        CHECK (status IN ('pending', 'succeeded', 'failed', 'cancelled', 'expired', 'refunded'));
    ALTER TABLE webhook_deliveries
      DROP CONSTRAINT chk_webhook_deliveries_event_type,
      ADD CONSTRAINT chk_webhook_deliveries_event_type
        CHECK (event_type IN ('payment.succeeded', 'payment.failed', 'payment.cancelled', 'payment.refunded'));
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX uq_payment_transactions_checkout_token_hash
      ON payment_transactions (checkout_token_hash)
      WHERE checkout_token_hash IS NOT NULL;
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS uq_payment_transactions_checkout_token_hash');
  await knex.raw(`
    ALTER TABLE webhook_deliveries
      DROP CONSTRAINT chk_webhook_deliveries_event_type,
      ADD CONSTRAINT chk_webhook_deliveries_event_type
        CHECK (event_type IN ('payment.succeeded', 'payment.failed', 'payment.refunded'));
    ALTER TABLE payment_transactions
      DROP CONSTRAINT chk_payment_transactions_status,
      ADD CONSTRAINT chk_payment_transactions_status
        CHECK (status IN ('pending', 'succeeded', 'failed', 'expired', 'refunded'));
  `);
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.dropColumns('checkout_token_hash', 'request_fingerprint', 'request_id', 'completed_at');
  });
}
