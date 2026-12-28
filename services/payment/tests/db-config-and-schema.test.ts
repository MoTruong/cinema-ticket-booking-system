import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildKnexConfig,
  parseBooleanEnv,
  parsePositiveInt,
  requireEnv,
} from '../src/db/config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serviceRoot = path.resolve(__dirname, '..');

describe('@ctbs/payment database config, migrations & seeds', () => {
  it('requireEnv throws fail-fast error when PAYMENT_DATABASE_URL is missing', () => {
    expect(() => requireEnv({}, 'PAYMENT_DATABASE_URL')).toThrow(
      /Missing required environment variable: PAYMENT_DATABASE_URL/,
    );
  });

  it('parsePositiveInt validates positive integers and rejects zero/negative/NaN', () => {
    expect(parsePositiveInt(undefined, 5000, 'DB_STATEMENT_TIMEOUT_MS')).toBe(5000);
    expect(() => parsePositiveInt('0', 5000, 'DB_STATEMENT_TIMEOUT_MS')).toThrow(
      /Invalid environment variable/,
    );
    expect(() => parsePositiveInt('-1', 5000, 'DB_STATEMENT_TIMEOUT_MS')).toThrow(
      /Invalid environment variable/,
    );
  });

  it('parseBooleanEnv validates DB_SSL values', () => {
    expect(parseBooleanEnv(undefined, false, 'DB_SSL')).toBe(false);
    expect(parseBooleanEnv('true', false, 'DB_SSL')).toBe(true);
    expect(parseBooleanEnv('false', true, 'DB_SSL')).toBe(false);
    expect(() => parseBooleanEnv('invalid', false, 'DB_SSL')).toThrow(
      /Invalid environment variable/,
    );
  });

  it('rejects pool configuration when DB_POOL_MIN > DB_POOL_MAX', () => {
    expect(() =>
      buildKnexConfig('test', {
        PAYMENT_TEST_DATABASE_URL: 'postgres://u:p@localhost:5432/cinema_payment_test',
        DB_POOL_MIN: '7',
      }),
    ).toThrow(/DB_POOL_MIN \(7\) cannot exceed DB_POOL_MAX \(5\)/);
  });

  it('respects DB_SSL flag in production for Docker vs Cloud PostgreSQL', () => {
    const noSsl = buildKnexConfig('production', {
      PAYMENT_DATABASE_URL: 'postgres://u:p@postgres:5432/cinema_payment',
      DB_SSL: 'false',
    });
    expect(typeof noSsl.connection === 'function' ? noSsl.connection() : null).toEqual({
      connectionString: 'postgres://u:p@postgres:5432/cinema_payment',
    });

    const withSsl = buildKnexConfig('production', {
      PAYMENT_DATABASE_URL: 'postgres://u:p@cloud.db:5432/cinema_payment',
      DB_SSL: 'true',
    });
    expect(typeof withSsl.connection === 'function' ? withSsl.connection() : null).toEqual({
      connectionString: 'postgres://u:p@cloud.db:5432/cinema_payment',
      ssl: { rejectUnauthorized: true },
    });
  });

  it('sets statement_timeout and UTC timezone in pool.afterCreate', () => {
    const cfg = buildKnexConfig('development', {
      PAYMENT_DATABASE_URL: 'postgres://u:p@localhost:5432/cinema_payment',
      DB_STATEMENT_TIMEOUT_MS: '6000',
    });
    const queries: string[] = [];
    const fakeConn = {
      query(sql: string, cb: (err?: Error | null) => void) {
        queries.push(sql);
        cb(null);
      },
    };
    cfg.pool?.afterCreate?.(fakeConn, (err: Error | null | undefined) => {
      expect(err).toBeNull();
    });
    expect(queries[0]).toBe("SET statement_timeout = 6000; SET TIME ZONE 'UTC';");
  });

  it('payment migration exports up/down and defines required constraints & partial unique index', async () => {
    const dir = path.join(serviceRoot, 'src/db/migrations');
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.js')).sort();
    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const file of files) {
      const mod = await import(pathToFileURL(path.join(dir, file)).href);
      expect(typeof mod.up).toBe('function');
      expect(typeof mod.down).toBe('function');
    }

    const sql = (
      await Promise.all(files.map((file) => fs.readFile(path.join(dir, file), 'utf8')))
    ).join('\n');
    expect(sql).toContain('chk_payment_transactions_provider');
    expect(sql).toContain('uq_payment_transactions_booking_succeeded');
    expect(sql).toContain('chk_webhook_deliveries_event_type');
    expect(sql).toContain('chk_webhook_deliveries_attempt_count');
    expect(sql).toContain('checkout_token_hash');
    expect(sql).toContain('payment.cancelled');
    expect(sql).toContain('refund_idempotency_key');
    expect(sql).toContain('uq_payment_transactions_refund_idempotency_key');
  });

  it('payment skeleton seed exports seed(knex)', async () => {
    const seedPath = path.join(serviceRoot, 'src/db/seeds/01_payment_skeleton.js');
    const mod = await import(pathToFileURL(seedPath).href);
    expect(typeof mod.seed).toBe('function');
  });
});
