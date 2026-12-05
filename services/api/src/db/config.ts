import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Knex } from 'knex';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type DbEnvironment = 'development' | 'test' | 'production';
export type EnvMap = Record<string, string | undefined>;

interface PgQueryConn {
  query(sql: string, cb: (err?: Error | null) => void): void;
}

/**
 * Parse and validate a positive integer from environment variables.
 */
export function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(
      `Invalid environment variable ${name}: expected positive integer, got "${raw}"`,
    );
  }
  return value;
}

/**
 * Parse and validate a boolean from environment variables ("true"/"false"/"1"/"0").
 */
export function parseBooleanEnv(raw: string | undefined, fallback: boolean, name: string): boolean {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  throw new Error(`Invalid environment variable ${name}: expected boolean, got "${raw}"`);
}

/**
 * Require a non-empty environment variable (fail-fast).
 */
export function requireEnv(env: EnvMap, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Build a Knex 3 configuration object for services/api.
 */
export function buildKnexConfig(
  targetEnv: DbEnvironment = 'development',
  env: EnvMap = process.env,
): Knex.Config {
  const urlEnvName = targetEnv === 'test' ? 'API_TEST_DATABASE_URL' : 'API_DATABASE_URL';
  const poolMin = parsePositiveInt(env.DB_POOL_MIN, targetEnv === 'test' ? 1 : 2, 'DB_POOL_MIN');
  const poolMax = parsePositiveInt(env.DB_POOL_MAX, targetEnv === 'test' ? 5 : 10, 'DB_POOL_MAX');
  if (poolMin > poolMax) {
    throw new Error(
      `Invalid pool configuration: DB_POOL_MIN (${poolMin}) cannot exceed DB_POOL_MAX (${poolMax})`,
    );
  }

  const statementTimeoutMs = parsePositiveInt(
    env.DB_STATEMENT_TIMEOUT_MS,
    5000,
    'DB_STATEMENT_TIMEOUT_MS',
  );
  const useSsl = parseBooleanEnv(env.DB_SSL, false, 'DB_SSL');

  return {
    client: 'pg',
    acquireConnectionTimeout: 5_000,
    connection: () => {
      const connectionString = requireEnv(env, urlEnvName);
      return useSsl
        ? { connectionString, ssl: { rejectUnauthorized: true } }
        : { connectionString };
    },
    pool: {
      min: poolMin,
      max: poolMax,
      afterCreate(
        conn: PgQueryConn,
        done: (err: Error | null | undefined, conn: PgQueryConn) => void,
      ) {
        conn.query(`SET statement_timeout = ${statementTimeoutMs}; SET TIME ZONE 'UTC';`, (err) => {
          done(err, conn);
        });
      },
    },
    migrations: {
      directory: path.join(__dirname, 'migrations'),
      tableName: 'knex_migrations',
      loadExtensions: ['.js'],
    },
    seeds: {
      directory: path.join(__dirname, 'seeds'),
      loadExtensions: ['.js'],
    },
  };
}
