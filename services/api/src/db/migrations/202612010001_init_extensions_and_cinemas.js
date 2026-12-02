/**
 * Migration 0001: PostgreSQL 17 extensions, cinemas, screens, and seats.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS btree_gist;');
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm;');

  await knex.schema.createTable('cinemas', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 150).notNullable();
    table.string('slug', 160).notNullable().unique();
    table.string('address', 300).notNullable();
    table.string('city', 100).notNullable();
    table.string('phone', 20).nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['city', 'is_active'], 'idx_cinemas_city_active');
  });

  await knex.schema.createTable('screens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('cinema_id').notNullable().references('id').inTable('cinemas').onDelete('CASCADE');
    table.string('name', 100).notNullable();
    table
      .specificType('supported_formats', 'TEXT[]')
      .notNullable()
      .defaultTo(knex.raw("ARRAY['2D']::TEXT[]"));
    table.smallint('row_count').notNullable();
    table.smallint('col_count').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['cinema_id', 'name'], { indexName: 'uq_screens_cinema_name' });
    table.unique(['id', 'cinema_id'], { indexName: 'uq_screens_id_cinema' });
    table.index(['cinema_id'], 'idx_screens_cinema_id');
  });

  await knex.raw(`
    ALTER TABLE screens
      ADD CONSTRAINT chk_screens_row_count CHECK (row_count BETWEEN 1 AND 30),
      ADD CONSTRAINT chk_screens_col_count CHECK (col_count BETWEEN 1 AND 40),
      ADD CONSTRAINT chk_screens_supported_formats CHECK (
        supported_formats <@ ARRAY['2D', '3D', 'IMAX']::TEXT[]
        AND cardinality(supported_formats) >= 1
      );
  `);

  await knex.schema.createTable('seats', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('screen_id').notNullable().references('id').inTable('screens').onDelete('CASCADE');
    table.string('row_label', 4).notNullable();
    table.smallint('seat_number').notNullable();
    table.string('seat_code', 10).notNullable();
    table.smallint('grid_row').notNullable();
    table.smallint('grid_col').notNullable();
    table.string('seat_type', 20).notNullable();
    table.string('pair_group_code', 10).nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['screen_id', 'seat_code'], { indexName: 'uq_seats_screen_code' });
    table.unique(['screen_id', 'grid_row', 'grid_col'], { indexName: 'uq_seats_screen_grid' });
    table.index(['screen_id', 'is_active'], 'idx_seats_screen_active');
  });

  await knex.raw(`
    ALTER TABLE seats
      ADD CONSTRAINT chk_seats_seat_number CHECK (seat_number > 0),
      ADD CONSTRAINT chk_seats_grid_row CHECK (grid_row >= 0),
      ADD CONSTRAINT chk_seats_grid_col CHECK (grid_col >= 0),
      ADD CONSTRAINT chk_seats_seat_type CHECK (seat_type IN ('standard', 'vip', 'couple'));
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('seats');
  await knex.schema.dropTableIfExists('screens');
  await knex.schema.dropTableIfExists('cinemas');
}
