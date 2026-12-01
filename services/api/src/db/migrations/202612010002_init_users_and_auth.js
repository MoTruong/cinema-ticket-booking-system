/**
 * Migration 0002: Users, RBAC cinema scoping, refresh token families, verification & reset tokens.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('email', 255).notNullable();
    table.string('password_hash', 255).notNullable();
    table.string('full_name', 150).notNullable();
    table.string('phone', 20).nullable();
    table.string('role', 20).notNullable();
    table
      .uuid('cinema_id')
      .nullable()
      .references('id')
      .inTable('cinemas')
      .onDelete('RESTRICT');
    table.boolean('is_email_verified').notNullable().defaultTo(false);
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('locked_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['role', 'cinema_id'], 'idx_users_role_cinema');
  });

  await knex.raw(`
    ALTER TABLE users
      ADD CONSTRAINT chk_users_role CHECK (role IN ('customer', 'staff', 'manager', 'admin')),
      ADD CONSTRAINT chk_users_role_cinema_scope CHECK (
        (role IN ('staff', 'manager') AND cinema_id IS NOT NULL)
        OR (role IN ('customer', 'admin') AND cinema_id IS NULL)
      );
    CREATE UNIQUE INDEX uq_users_email_lower ON users (LOWER(email));
  `);

  await knex.schema.createTable('refresh_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.uuid('family_id').notNullable();
    table.string('token_hash', 64).notNullable().unique();
    table
      .uuid('replaced_by_token_id')
      .nullable()
      .references('id')
      .inTable('refresh_tokens')
      .onDelete('SET NULL');
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table.string('revoked_reason', 50).nullable();
    table.string('user_agent', 512).nullable();
    table.specificType('ip_address', 'INET').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['family_id'], 'idx_refresh_tokens_family_id');
  });

  await knex.raw(`
    ALTER TABLE refresh_tokens
      ADD CONSTRAINT chk_refresh_tokens_revoked_reason CHECK (
        revoked_reason IS NULL
        OR revoked_reason IN ('logout', 'rotated', 'reuse_detected', 'password_changed', 'account_locked')
      );
    CREATE INDEX idx_refresh_tokens_user_active
      ON refresh_tokens (user_id)
      WHERE revoked_at IS NULL;
  `);

  await knex.schema.createTable('email_verification_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('token_hash', 64).notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('used_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['user_id'], 'idx_email_verification_tokens_user');
  });

  await knex.schema.createTable('password_reset_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('token_hash', 64).notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('used_at', { useTz: true }).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['user_id'], 'idx_password_reset_tokens_user');
  });
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('password_reset_tokens');
  await knex.schema.dropTableIfExists('email_verification_tokens');
  await knex.schema.dropTableIfExists('refresh_tokens');
  await knex.schema.dropTableIfExists('users');
}
