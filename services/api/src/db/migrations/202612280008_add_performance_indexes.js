/**
 * Migration 0008: Add missing performance indexes for showtime listing,
 * admin booking pagination, seat lookup, and webhook event reconciliation.
 *
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_showtimes_status_starts
    ON showtimes (status, starts_at);
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_bookings_created_id_desc
    ON bookings (created_at DESC, id DESC);
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_booking_seats_seat_id
    ON booking_seats (seat_id);
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_processed_webhook_events_booking_id
    ON processed_webhook_events (booking_id);
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS idx_processed_webhook_events_booking_id;');
  await knex.raw('DROP INDEX IF EXISTS idx_booking_seats_seat_id;');
  await knex.raw('DROP INDEX IF EXISTS idx_bookings_created_id_desc;');
  await knex.raw('DROP INDEX IF EXISTS idx_showtimes_status_starts;');
}
