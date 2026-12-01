import knex from 'knex';
import { buildKnexConfig, requireEnv } from '../../knexfile.js';

let dbInstance = null;

/**
 * Create a new Knex client for services/api with fail-fast env validation.
 * @param {'development' | 'test' | 'production'} [targetEnv]
 * @param {NodeJS.ProcessEnv} [env=process.env]
 */
export function createDbClient(
  targetEnv = /** @type {'development' | 'test' | 'production'} */ (
    process.env.NODE_ENV || 'development'
  ),
  env = process.env,
) {
  const urlEnvName = targetEnv === 'test' ? 'API_TEST_DATABASE_URL' : 'API_DATABASE_URL';
  requireEnv(env, urlEnvName);
  return knex(buildKnexConfig(targetEnv, env));
}

/**
 * Get or initialize the singleton Knex client for services/api.
 */
export function getDb() {
  if (!dbInstance) {
    dbInstance = createDbClient();
  }
  return dbInstance;
}

/**
 * Gracefully close the singleton Knex pool.
 */
export async function destroyDb() {
  if (dbInstance) {
    await dbInstance.destroy();
    dbInstance = null;
  }
}
