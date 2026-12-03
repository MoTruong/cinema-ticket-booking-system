/**
 * Migration 0006: Bookings, booking_seats (with partial unique index), booking_concessions, processed_webhook_events.
 * @param {import('knex').Knex} knex
 */
export async function up(knex) {
  await knex.schema.createTable('bookings', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('booking_code', 16).notNullable().unique();
    table
      .uuid('showtime_id')
      .notNullable()
      .references('id')
      .inTable('showtimes')
      .onDelete('RESTRICT');
    table.uuid('cinema_id').notNullable().references('id').inTable('cinemas').onDelete('RESTRICT');
    table.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.string('customer_name', 150).notNullable();
    table.string('customer_email', 255).notNullable();
    table.string('customer_phone', 20).notNullable();
    table.string('guest_manage_token_hash', 64).nullable();
    table.string('status', 20).notNullable().defaultTo('pending_payment');
    table.integer('seats_total_vnd').notNullable();
    table.integer('concessions_total_vnd').notNullable().defaultTo(0);
    table.integer('total_amount_vnd').notNullable();
    table.uuid('payment_transaction_id').nullable();
    table.timestamp('payment_expires_at', { useTz: true }).nullable();
    table.timestamp('confirmed_at', { useTz: true }).nullable();
    table.timestamp('cancelled_at', { useTz: true }).nullable();
    table.string('cancellation_reason', 255).nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['id', 'showtime_id'], { indexName: 'uq_bookings_id_showtime' });
    table.index(['cinema_id', 'status', 'confirmed_at'], 'idx_bookings_cinema_status_confirmed');
    table.index(['showtime_id', 'status'], 'idx_bookings_showtime_status');
  });

  await knex.raw(`
    ALTER TABLE bookings
      ADD CONSTRAINT fk_bookings_showtime_cinema FOREIGN KEY (showtime_id, cinema_id)
        REFERENCES showtimes (id, cinema_id) ON DELETE RESTRICT,
      ADD CONSTRAINT chk_bookings_status CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded')),
      ADD CONSTRAINT chk_bookings_seats_total CHECK (seats_total_vnd >= 0),
      ADD CONSTRAINT chk_bookings_concessions_total CHECK (concessions_total_vnd >= 0),
      ADD CONSTRAINT chk_bookings_total_amount CHECK (total_amount_vnd = seats_total_vnd + concessions_total_vnd);
    CREATE INDEX idx_bookings_user_created
      ON bookings (user_id, created_at DESC)
      WHERE user_id IS NOT NULL;
    CREATE INDEX idx_bookings_pending_expires
      ON bookings (payment_expires_at)
      WHERE status = 'pending_payment';
  `);

  await knex.schema.createTable('booking_seats', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('booking_id').notNullable().references('id').inTable('bookings').onDelete('CASCADE');
    table
      .uuid('showtime_id')
      .notNullable()
      .references('id')
      .inTable('showtimes')
      .onDelete('RESTRICT');
    table.uuid('seat_id').notNullable().references('id').inTable('seats').onDelete('RESTRICT');
    table.string('seat_code_snapshot', 10).notNullable();
    table.string('seat_type_snapshot', 20).notNullable();
    table.integer('unit_price_vnd').notNullable();
    table.string('status', 20).notNullable().defaultTo('pending_payment');
    table.string('ticket_qr_code', 64).nullable().unique();
    table.timestamp('checked_in_at', { useTz: true }).nullable();
    table.uuid('checked_in_by').nullable().references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['booking_id'], 'idx_booking_seats_booking_id');
    table.index(['showtime_id', 'status'], 'idx_booking_seats_showtime_status');
  });

  await knex.raw(`
    ALTER TABLE booking_seats
      ADD CONSTRAINT fk_booking_seats_booking_showtime FOREIGN KEY (booking_id, showtime_id)
        REFERENCES bookings (id, showtime_id) ON DELETE CASCADE,
      ADD CONSTRAINT chk_booking_seats_seat_type CHECK (seat_type_snapshot IN ('standard', 'vip', 'couple')),
      ADD CONSTRAINT chk_booking_seats_unit_price CHECK (unit_price_vnd >= 0),
      ADD CONSTRAINT chk_booking_seats_status CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded'));
    CREATE UNIQUE INDEX uq_booking_seats_active
      ON booking_seats (showtime_id, seat_id)
      WHERE status IN ('pending_payment', 'confirmed');
  `);

  await knex.schema.createTable('booking_concessions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('booking_id').notNullable().references('id').inTable('bookings').onDelete('CASCADE');
    table
      .uuid('concession_item_id')
      .notNullable()
      .references('id')
      .inTable('concession_items')
      .onDelete('RESTRICT');
    table.string('item_name_snapshot', 150).notNullable();
    table.smallint('quantity').notNullable();
    table.integer('unit_price_vnd').notNullable();
    table.integer('line_total_vnd').notNullable();

    table.index(['booking_id'], 'idx_booking_concessions_booking_id');
  });

  await knex.raw(`
    ALTER TABLE booking_concessions
      ADD CONSTRAINT chk_booking_concessions_quantity CHECK (quantity BETWEEN 1 AND 20),
      ADD CONSTRAINT chk_booking_concessions_unit_price CHECK (unit_price_vnd >= 0),
      ADD CONSTRAINT chk_booking_concessions_line_total CHECK (line_total_vnd = quantity * unit_price_vnd);
  `);

  await knex.schema.createTable('processed_webhook_events', (table) => {
    table.uuid('event_id').primary();
    table.string('source_service', 50).notNullable();
    table.string('event_type', 80).notNullable();
    table.uuid('booking_id').nullable().references('id').inTable('bookings').onDelete('SET NULL');
    table.timestamp('processed_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

/**
 * @param {import('knex').Knex} knex
 */
export async function down(knex) {
  await knex.schema.dropTableIfExists('processed_webhook_events');
  await knex.schema.dropTableIfExists('booking_concessions');
  await knex.schema.dropTableIfExists('booking_seats');
  await knex.schema.dropTableIfExists('bookings');
}
