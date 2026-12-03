/**
 * Migration 0005: Showtimes (with btree_gist overlap exclusion) and seat_holds (Method 1).
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('showtimes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('movie_id').notNullable().references('id').inTable('movies').onDelete('RESTRICT');
    table.uuid('cinema_id').notNullable().references('id').inTable('cinemas').onDelete('RESTRICT');
    table.uuid('screen_id').notNullable().references('id').inTable('screens').onDelete('RESTRICT');
    table.string('format', 10).notNullable();
    table.timestamp('starts_at', { useTz: true }).notNullable();
    table.timestamp('ends_at', { useTz: true }).notNullable();
    table.string('status', 20).notNullable().defaultTo('draft');
    table.uuid('created_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['id', 'cinema_id'], { indexName: 'uq_showtimes_id_cinema' });
    table.index(['status', 'cinema_id', 'format', 'starts_at'], 'idx_showtimes_cinema_search');
    table.index(['status', 'movie_id', 'format', 'starts_at'], 'idx_showtimes_movie_search');
    table.index(['movie_id', 'starts_at'], 'idx_showtimes_movie_starts');
  });

  await knex.raw(`
    ALTER TABLE showtimes
      ADD CONSTRAINT fk_showtimes_screen_cinema FOREIGN KEY (screen_id, cinema_id)
        REFERENCES screens (id, cinema_id) ON DELETE RESTRICT,
      ADD CONSTRAINT chk_showtimes_format CHECK (format IN ('2D', '3D', 'IMAX')),
      ADD CONSTRAINT chk_showtimes_status CHECK (status IN ('draft', 'on_sale', 'started', 'completed', 'cancelled')),
      ADD CONSTRAINT chk_showtimes_time_range CHECK (ends_at > starts_at),
      ADD CONSTRAINT excl_showtimes_screen_overlap EXCLUDE USING gist (
        screen_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
      ) WHERE (status <> 'cancelled');
    CREATE INDEX idx_showtimes_cinema_starts ON showtimes (cinema_id, starts_at DESC);
  `);

  await knex.schema.createTable('seat_holds', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('showtime_id')
      .notNullable()
      .references('id')
      .inTable('showtimes')
      .onDelete('CASCADE');
    table.uuid('seat_id').notNullable().references('id').inTable('seats').onDelete('CASCADE');
    table.uuid('hold_token').notNullable();
    table.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.specificType('ip_address', 'INET').nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['showtime_id', 'seat_id'], { indexName: 'uq_seat_holds_showtime_seat' });
    table.index(['showtime_id', 'expires_at'], 'idx_seat_holds_showtime_expires');
    table.index(['hold_token'], 'idx_seat_holds_hold_token');
    table.index(['expires_at'], 'idx_seat_holds_expires_at');
  });

  await knex.raw(`
    CREATE INDEX idx_seat_holds_user_expires
      ON seat_holds (user_id, expires_at)
      WHERE user_id IS NOT NULL;
    CREATE INDEX idx_seat_holds_ip_expires
      ON seat_holds (ip_address, expires_at)
      WHERE ip_address IS NOT NULL;
  `);
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('seat_holds');
  await knex.schema.dropTableIfExists('showtimes');
}
