import knex, { type Knex } from 'knex';
import { buildKnexConfig, requireEnv, type DbEnvironment, type EnvMap } from './config.js';

let dbInstance: Knex | null = null;

function resolveTargetEnv(env: EnvMap): DbEnvironment {
  const raw = env.NODE_ENV;
  if (raw === 'test' || raw === 'production') {
    return raw;
  }
  return 'development';
}

/**
 * Create a new Knex client for services/api with fail-fast env validation.
 */
export function createDbClient(
  targetEnv: DbEnvironment = resolveTargetEnv(process.env),
  env: EnvMap = process.env,
): Knex {
  const urlEnvName = targetEnv === 'test' ? 'API_TEST_DATABASE_URL' : 'API_DATABASE_URL';
  requireEnv(env, urlEnvName);
  return knex(buildKnexConfig(targetEnv, env));
}

/**
 * Get or initialize the singleton Knex client for services/api.
 */
export function getDb(): Knex {
  if (!dbInstance) {
    dbInstance = createDbClient();
  }
  return dbInstance;
}

/**
 * Gracefully close the singleton Knex pool.
 */
export async function destroyDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.destroy();
    dbInstance = null;
  }
}
