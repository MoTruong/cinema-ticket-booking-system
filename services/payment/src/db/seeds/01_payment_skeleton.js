/**
 * Skeleton seed for services/payment (idempotent).
 * Payment transactions are generated dynamically during booking checkout;
 * this seed verifies DB connectivity and keeps `knex seed:run` green out of the box.
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  await knex.raw('SELECT 1');
}
