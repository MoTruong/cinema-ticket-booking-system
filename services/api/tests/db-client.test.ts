import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDbClient, destroyDb, getDb } from '../src/db/client.js';

const testDatabaseUrl = 'postgres://localhost:5432/cinema_api_test';
const runtimeDatabaseUrl = 'postgres://localhost:5432/cinema_api';

describe('Core API database client', () => {
  afterEach(async () => {
    await destroyDb();
    vi.unstubAllEnvs();
  });

  it.each([
    ['test', 'API_TEST_DATABASE_URL'],
    ['production', 'API_DATABASE_URL'],
    ['development', 'API_DATABASE_URL'],
  ] as const)('selects the required database URL for %s', async (mode, envKey) => {
    vi.stubEnv('NODE_ENV', mode);
    vi.stubEnv(envKey, undefined);
    expect(() => createDbClient()).toThrow(`Missing required environment variable: ${envKey}`);

    const databaseUrl = mode === 'test' ? testDatabaseUrl : runtimeDatabaseUrl;
    vi.stubEnv(envKey, databaseUrl);
    const client = createDbClient();

    try {
      const connection = client.client.config.connection;
      expect(typeof connection).toBe('function');
      expect(typeof connection === 'function' && (await connection())).toMatchObject({
        connectionString: databaseUrl,
      });
    } finally {
      await client.destroy();
    }
  });

  it('reuses the pool until destroyDb and creates a new one on the next getDb', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('API_TEST_DATABASE_URL', testDatabaseUrl);
    const first = getDb();
    const destroy = vi.spyOn(first, 'destroy');

    expect(getDb()).toBe(first);
    await destroyDb();
    await destroyDb();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(getDb()).not.toBe(first);
  });
});
