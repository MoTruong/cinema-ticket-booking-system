/**
 * Migration 0003 (cinema_payment): support idempotent refunds on payment_transactions.
 * Additive migration preserving backwards compatibility with earlier schema versions.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.string('refund_idempotency_key', 128).nullable();
    table.string('refund_request_fingerprint', 64).nullable();
    table.string('refund_reason', 255).nullable();
  });

  await knex.raw(`
    CREATE UNIQUE INDEX uq_payment_transactions_refund_idempotency_key
      ON payment_transactions (refund_idempotency_key)
      WHERE refund_idempotency_key IS NOT NULL;
  `);
}

/** @param {import('knex').Knex} knex */
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS uq_payment_transactions_refund_idempotency_key');
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.dropColumns('refund_idempotency_key', 'refund_request_fingerprint', 'refund_reason');
  });
}
