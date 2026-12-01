/**
 * Migration 0003: Genres, movies (with pg_trgm autocomplete index), and movie_genres.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('genres', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 100).notNullable().unique();
    table.string('slug', 120).notNullable().unique();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('movies', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('title', 255).notNullable();
    table.string('slug', 280).notNullable().unique();
    table.text('synopsis').nullable();
    table.smallint('duration_minutes').notNullable();
    table.date('release_date').notNullable();
    table.date('end_date').nullable();
    table.string('age_rating', 10).notNullable();
    table.string('language', 50).notNullable();
    table.string('subtitle', 50).nullable();
    table.string('director', 150).nullable();
    table.text('cast_members').nullable();
    table.string('poster_url', 500).nullable();
    table.string('trailer_url', 500).nullable();
    table.string('status', 20).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE movies
      ADD CONSTRAINT chk_movies_duration CHECK (duration_minutes > 0),
      ADD CONSTRAINT chk_movies_age_rating CHECK (age_rating IN ('P', 'K', 'T13', 'T16', 'T18', 'C')),
      ADD CONSTRAINT chk_movies_status CHECK (status IN ('coming_soon', 'now_showing', 'ended')),
      ADD CONSTRAINT chk_movies_dates CHECK (end_date IS NULL OR end_date >= release_date);
    CREATE INDEX idx_movies_status_release ON movies (status, release_date DESC);
    CREATE INDEX idx_movies_title_trgm ON movies USING GIN (title gin_trgm_ops);
  `);

  await knex.schema.createTable('movie_genres', (table) => {
    table
      .uuid('movie_id')
      .notNullable()
      .references('id')
      .inTable('movies')
      .onDelete('CASCADE');
    table
      .uuid('genre_id')
      .notNullable()
      .references('id')
      .inTable('genres')
      .onDelete('CASCADE');

    table.primary(['movie_id', 'genre_id']);
    table.index(['genre_id'], 'idx_movie_genres_genre_id');
  });
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('movie_genres');
  await knex.schema.dropTableIfExists('movies');
  await knex.schema.dropTableIfExists('genres');
}
