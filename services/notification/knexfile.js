import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * @param {string | undefined} raw
 * @param {number} fallback
 * @param {string} name
 * @returns {number}
 */
export function parsePositiveInt(raw, fallback, name) {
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
 * @param {string | undefined} raw
 * @param {boolean} fallback
 * @param {string} name
 * @returns {boolean}
 */
export function parseBooleanEnv(raw, fallback, name) {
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
 * @param {NodeJS.ProcessEnv} env
 * @param {string} name
 * @returns {string}
 */
export function requireEnv(env, name) {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

/**
 * Build a Knex 3 CLI configuration object for services/notification.
 * @param {'development' | 'test' | 'production'} targetEnv
 * @param {NodeJS.ProcessEnv} [env=process.env]
 */
export function buildKnexConfig(targetEnv = 'development', env = process.env) {
  const urlEnvName =
    targetEnv === 'test' ? 'NOTIFICATION_TEST_DATABASE_URL' : 'NOTIFICATION_DATABASE_URL';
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
    connection: () => {
      const connectionString = requireEnv(env, urlEnvName);
      return useSsl
        ? { connectionString, ssl: { rejectUnauthorized: true } }
        : { connectionString };
    },
    pool: {
      min: poolMin,
      max: poolMax,
      afterCreate(conn, done) {
        conn.query(`SET statement_timeout = ${statementTimeoutMs}; SET TIME ZONE 'UTC';`, (err) => {
          done(err, conn);
        });
      },
    },
    migrations: {
      directory: path.join(__dirname, 'src', 'db', 'migrations'),
      tableName: 'knex_migrations',
      loadExtensions: ['.js'],
    },
    seeds: {
      directory: path.join(__dirname, 'src', 'db', 'seeds'),
      loadExtensions: ['.js'],
    },
  };
}

const knexConfig = {
  development: buildKnexConfig('development'),
  test: buildKnexConfig('test'),
  production: buildKnexConfig('production'),
};

export default knexConfig;
