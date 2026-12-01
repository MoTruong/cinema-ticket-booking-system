/**
 * Skeleton seed for services/notification (idempotent).
 * Email/QR delivery logs are created dynamically when notifications are dispatched;
 * this seed verifies DB connectivity and keeps `knex seed:run` green out of the box.
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex.raw('SELECT 1');
}
