/**
 * Migration 0002 (cinema_notification): widen notification_logs.request_id to varchar(128)
 * to match SAFE_REQUEST_ID_REGEX across API, Payment, and Notification.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw('ALTER TABLE notification_logs ALTER COLUMN request_id TYPE varchar(128);');
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.raw(
    'UPDATE notification_logs SET request_id = LEFT(request_id, 64) WHERE char_length(request_id) > 64;',
  );
  await knex.raw('ALTER TABLE notification_logs ALTER COLUMN request_id TYPE varchar(64);');
}
