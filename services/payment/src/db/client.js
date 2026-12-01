import knex from 'knex';
import { buildKnexConfig, requireEnv } from '../../knexfile.js';

let dbInstance = null;

/**
 * Create a new Knex client for services/payment with fail-fast env validation.
 * @param {'development' | 'test' | 'production'} [targetEnv]
 * @param {NodeJS.ProcessEnv} [env=process.env]
 */
export function createDbClient(
  targetEnv = /** @type {'development' | 'test' | 'production'} */ (
    process.env.NODE_ENV || 'development'
  ),
  env = process.env,
) {
  const urlEnvName = targetEnv === 'test' ? 'PAYMENT_TEST_DATABASE_URL' : 'PAYMENT_DATABASE_URL';
  requireEnv(env, urlEnvName);
  return knex(buildKnexConfig(targetEnv, env));
}

export function getDb() {
  if (!dbInstance) {
    dbInstance = createDbClient();
  }
  return dbInstance;
}

export async function destroyDb() {
  if (dbInstance) {
    await dbInstance.destroy();
    dbInstance = null;
  }
}
