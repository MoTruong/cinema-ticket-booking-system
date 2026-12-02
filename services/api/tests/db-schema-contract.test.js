import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  buildKnexConfig as buildApiKnexConfig,
  parsePositiveInt,
  requireEnv,
} from '../knexfile.js';
import { buildKnexConfig as buildPaymentKnexConfig } from '../../payment/knexfile.js';
import { buildKnexConfig as buildNotificationKnexConfig } from '../../notification/knexfile.js';
import { SEED_IDS } from '../src/db/seed-ids.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

test('requireEnv throws fail-fast error when variable is missing or blank', () => {
  assert.throws(
    () => requireEnv({}, 'API_DATABASE_URL'),
    /Missing required environment variable: API_DATABASE_URL/,
  );
  assert.throws(
    () => requireEnv({ API_DATABASE_URL: '   ' }, 'API_DATABASE_URL'),
    /Missing required environment variable/,
  );
  assert.equal(
    requireEnv({ API_DATABASE_URL: ' postgres://u:p@h/d ' }, 'API_DATABASE_URL'),
    'postgres://u:p@h/d',
  );
});

test('parsePositiveInt validates positive integers and rejects invalid values', () => {
  assert.equal(parsePositiveInt(undefined, 5000, 'DB_STATEMENT_TIMEOUT_MS'), 5000);
  assert.equal(parsePositiveInt('3000', 5000, 'DB_STATEMENT_TIMEOUT_MS'), 3000);
  assert.throws(
    () => parsePositiveInt('0', 5000, 'DB_STATEMENT_TIMEOUT_MS'),
    /Invalid environment variable/,
  );
  assert.throws(
    () => parsePositiveInt('-10', 5000, 'DB_STATEMENT_TIMEOUT_MS'),
    /Invalid environment variable/,
  );
  assert.throws(
    () => parsePositiveInt('abc', 5000, 'DB_STATEMENT_TIMEOUT_MS'),
    /Invalid environment variable/,
  );
});

test('all 3 services knexfile fail fast when DATABASE_URL is missing and configure statement_timeout', () => {
  const cases = [
    {
      name: 'api',
      build: buildApiKnexConfig,
      envKey: 'API_DATABASE_URL',
      testKey: 'API_TEST_DATABASE_URL',
    },
    {
      name: 'payment',
      build: buildPaymentKnexConfig,
      envKey: 'PAYMENT_DATABASE_URL',
      testKey: 'PAYMENT_TEST_DATABASE_URL',
    },
    {
      name: 'notification',
      build: buildNotificationKnexConfig,
      envKey: 'NOTIFICATION_DATABASE_URL',
      testKey: 'NOTIFICATION_TEST_DATABASE_URL',
    },
  ];

  for (const { build, envKey, testKey } of cases) {
    const devCfg = build('development', { DB_STATEMENT_TIMEOUT_MS: '4500' });
    assert.throws(() => devCfg.connection(), new RegExp(envKey));

    const testCfg = build('test', { [testKey]: 'postgres://u:p@localhost:5432/test_db' });
    assert.deepEqual(testCfg.connection(), {
      connectionString: 'postgres://u:p@localhost:5432/test_db',
    });

    const prodCfg = build('production', { [envKey]: 'postgres://u:p@db.internal:5432/prod_db' });
    assert.deepEqual(prodCfg.connection(), {
      connectionString: 'postgres://u:p@db.internal:5432/prod_db',
      ssl: { rejectUnauthorized: true },
    });

    // Verify pool.afterCreate sets statement_timeout and UTC timezone
    const queries = [];
    const fakeConn = {
      query(sql, cb) {
        queries.push(sql);
        cb(null);
      },
    };
    let doneCalled = false;
    devCfg.pool.afterCreate(fakeConn, (err, conn) => {
      assert.equal(err, null);
      assert.equal(conn, fakeConn);
      doneCalled = true;
    });
    assert.equal(doneCalled, true);
    assert.equal(queries[0], "SET statement_timeout = 4500; SET TIME ZONE 'UTC';");
  }
});

test('all migrations across all 3 services export up and down functions', async () => {
  const migrationDirs = [
    { dir: path.join(repoRoot, 'services/api/src/db/migrations'), expectedCount: 6 },
    { dir: path.join(repoRoot, 'services/payment/src/db/migrations'), expectedCount: 1 },
    { dir: path.join(repoRoot, 'services/notification/src/db/migrations'), expectedCount: 1 },
  ];

  for (const { dir, expectedCount } of migrationDirs) {
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.js')).sort();
    assert.equal(files.length, expectedCount, `Expected ${expectedCount} migrations in ${dir}`);

    for (const file of files) {
      const mod = await import(pathToFileURL(path.join(dir, file)).href);
      assert.equal(typeof mod.up, 'function', `${file} must export up(knex)`);
      assert.equal(typeof mod.down, 'function', `${file} must export down(knex)`);
    }
  }
});

test('SEED_IDS contains only unique valid RFC-4122 v4 UUIDs', () => {
  const allIds = Object.values(SEED_IDS).flatMap((group) => Object.values(group));
  assert.ok(allIds.length >= 20);
  const uniqueIds = new Set(allIds);
  assert.equal(uniqueIds.size, allIds.length, 'Duplicate UUID detected in SEED_IDS');

  for (const id of allIds) {
    assert.match(id, UUID_REGEX, `Invalid UUID v4 in SEED_IDS: ${id}`);
  }
});

test('all critical ERD constraints and indexes are defined in migrations', async () => {
  const migrationDirs = [
    path.join(repoRoot, 'services/api/src/db/migrations'),
    path.join(repoRoot, 'services/payment/src/db/migrations'),
    path.join(repoRoot, 'services/notification/src/db/migrations'),
  ];
  const allMigrationFiles = (
    await Promise.all(
      migrationDirs.map(async (dir) => {
        const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.js')).sort();
        return files.map((f) => path.join(dir, f));
      }),
    )
  ).flat();
  const combinedSql = (
    await Promise.all(allMigrationFiles.map((filePath) => fs.readFile(filePath, 'utf8')))
  ).join('\n');

  const requiredMarkers = [
    'CREATE EXTENSION IF NOT EXISTS btree_gist',
    'CREATE EXTENSION IF NOT EXISTS pg_trgm',
    'uq_screens_id_cinema',
    'chk_users_role_cinema_scope',
    'uq_users_email_lower',
    'idx_movies_title_trgm',
    'uq_showtimes_id_cinema',
    'fk_showtimes_screen_cinema',
    'idx_showtimes_cinema_search',
    'idx_showtimes_movie_search',
    'excl_showtimes_screen_overlap',
    'uq_seat_holds_showtime_seat',
    'idx_seat_holds_user_expires',
    'idx_seat_holds_ip_expires',
    'guest_manage_token_hash',
    'uq_bookings_id_showtime',
    'fk_bookings_showtime_cinema',
    'fk_booking_seats_booking_showtime',
    "('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded')",
    'uq_booking_seats_active',
    "WHERE status IN ('pending_payment', 'confirmed')",
    "WHERE (status <> 'cancelled')",
    'chk_payment_transactions_provider',
    'uq_payment_transactions_booking_succeeded',
    'chk_webhook_deliveries_event_type',
    'chk_webhook_deliveries_attempt_count',
    'chk_notification_logs_attempt_count',
  ];

  for (const marker of requiredMarkers) {
    assert.ok(combinedSql.includes(marker), `Missing required SQL constraint/index: ${marker}`);
  }
});

test('all seed files export seed(knex) function', async () => {
  const seedFiles = [
    'services/api/src/db/seeds/01_cinemas_screens_seats.js',
    'services/api/src/db/seeds/03_genres_and_movies.js',
    'services/api/src/db/seeds/04_pricing_holidays_concessions.js',
    'services/api/src/db/seeds/05_showtimes.js',
    'services/payment/src/db/seeds/01_payment_skeleton.js',
    'services/notification/src/db/seeds/01_notification_skeleton.js',
  ];

  for (const relPath of seedFiles) {
    const mod = await import(pathToFileURL(path.join(repoRoot, relPath)).href);
    assert.equal(typeof mod.seed, 'function', `${relPath} must export seed(knex)`);
  }

  // Verify 02_users.js exports seed(knex) without requiring native bcrypt binary when node_modules is absent
  const usersSeedSrc = await fs.readFile(
    path.join(repoRoot, 'services/api/src/db/seeds/02_users.js'),
    'utf8',
  );
  assert.match(usersSeedSrc, /export async function seed\(knex\)/);
  assert.match(usersSeedSrc, /SEED_DEMO_PASSWORD/);
});

test('init-databases.sql enforces 3 isolated databases and revokes PUBLIC access', async () => {
  const initSql = await fs.readFile(
    path.join(repoRoot, 'infra/postgres/init-databases.sql'),
    'utf8',
  );

  for (const db of ['cinema_api', 'cinema_payment', 'cinema_notification']) {
    assert.ok(initSql.includes(`CREATE DATABASE ${db}`), `Missing database ${db}`);
    assert.ok(
      initSql.includes(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`),
      `Missing PUBLIC revoke on ${db}`,
    );
  }
});
