/**
 * Migration 0004: Pricing rules matrix (Option A), holidays, and concession items.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('pricing_rules', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 150).notNullable();
    table
      .uuid('cinema_id')
      .nullable()
      .references('id')
      .inTable('cinemas')
      .onDelete('CASCADE');
    table.string('format', 10).notNullable();
    table.string('seat_type', 20).notNullable();
    table.string('day_type', 20).notNullable();
    table.string('time_slot', 20).notNullable();
    table.integer('price_vnd').notNullable();
    table.date('effective_from').notNullable().defaultTo(knex.raw('CURRENT_DATE'));
    table.date('effective_to').nullable();
    table.smallint('priority').notNullable().defaultTo(0);
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(
      ['format', 'seat_type', 'day_type', 'time_slot', 'is_active', 'cinema_id'],
      'idx_pricing_rules_lookup',
    );
  });

  await knex.raw(`
    ALTER TABLE pricing_rules
      ADD CONSTRAINT chk_pricing_rules_format CHECK (format IN ('2D', '3D', 'IMAX')),
      ADD CONSTRAINT chk_pricing_rules_seat_type CHECK (seat_type IN ('standard', 'vip', 'couple')),
      ADD CONSTRAINT chk_pricing_rules_day_type CHECK (day_type IN ('weekday', 'weekend', 'holiday')),
      ADD CONSTRAINT chk_pricing_rules_time_slot CHECK (time_slot IN ('morning', 'afternoon', 'evening', 'late_night', 'all_day')),
      ADD CONSTRAINT chk_pricing_rules_price CHECK (price_vnd >= 0),
      ADD CONSTRAINT chk_pricing_rules_dates CHECK (effective_to IS NULL OR effective_to >= effective_from);
  `);

  await knex.schema.createTable('holidays', (table) => {
    table.date('holiday_date').primary();
    table.string('name', 150).notNullable();
  });

  await knex.schema.createTable('concession_items', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('cinema_id')
      .nullable()
      .references('id')
      .inTable('cinemas')
      .onDelete('CASCADE');
    table.string('name', 150).notNullable();
    table.text('description').nullable();
    table.string('image_url', 500).nullable();
    table.integer('price_vnd').notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['cinema_id', 'is_active'], 'idx_concession_items_cinema_active');
  });

  await knex.raw(`
    ALTER TABLE concession_items
      ADD CONSTRAINT chk_concession_items_price CHECK (price_vnd >= 0);
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('concession_items');
  await knex.schema.dropTableIfExists('holidays');
  await knex.schema.dropTableIfExists('pricing_rules');
}
