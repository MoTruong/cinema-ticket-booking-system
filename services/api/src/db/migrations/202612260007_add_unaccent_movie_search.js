/**
 * Migration 0007: Enable PostgreSQL unaccent extension, immutable_unaccent helper,
 * and GIN trigram index for accent-insensitive Vietnamese movie search.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS unaccent;');
  await knex.raw(`
    CREATE OR REPLACE FUNCTION immutable_unaccent(text)
    RETURNS text
    LANGUAGE sql
    IMMUTABLE PARALLEL SAFE STRICT
    SET search_path = public
    AS $$
      SELECT unaccent($1);
    $$;
  `);
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_movies_title_unaccent_trgm
      ON movies USING GIN (immutable_unaccent(title) gin_trgm_ops);
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS idx_movies_title_unaccent_trgm;');
  await knex.raw('DROP FUNCTION IF EXISTS immutable_unaccent(text);');
}
