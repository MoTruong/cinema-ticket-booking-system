import type { Server } from 'node:http';
import knex, { type Knex } from 'knex';
import { PAYMENT_SERVICE_NAME, createApp } from './index.js';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function integerEnv(name: string, minimum: number, maximum: number): number {
  const value = Number(requiredEnv(name));
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

function booleanEnv(name: string): boolean {
  const value = requiredEnv(name).toLowerCase();
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be either true or false`);
}

function createDatabase(): Knex {
  const poolMin = integerEnv('DB_POOL_MIN', 0, 100);
  const poolMax = integerEnv('DB_POOL_MAX', 1, 100);
  if (poolMin > poolMax) throw new Error('DB_POOL_MIN must be less than or equal to DB_POOL_MAX');

  return knex({
    client: 'pg',
    connection: {
      connectionString: requiredEnv('PAYMENT_DATABASE_URL'),
      ssl: booleanEnv('DB_SSL'),
      statement_timeout: integerEnv('DB_STATEMENT_TIMEOUT_MS', 1, 3_600_000),
    },
    pool: { min: poolMin, max: poolMax },
    acquireConnectionTimeout: 5_000,
  });
}

export async function start(): Promise<Server> {
  const port = integerEnv('PAYMENT_PORT', 1, 65_535);
  const database = createDatabase();

  try {
    await database.raw('select 1');
    const server = createApp(database).listen(port, '0.0.0.0', () => {
      process.stdout.write(
        `${JSON.stringify({ level: 'info', service: PAYMENT_SERVICE_NAME, port })}\n`,
      );
    });
    const shutdown = (): void => {
      server.close(() => void database.destroy());
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    return server;
  } catch (error) {
    await database.destroy();
    throw error;
  }
}

void start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown startup error';
  console.error(JSON.stringify({ level: 'error', service: PAYMENT_SERVICE_NAME, message }));
  process.exitCode = 1;
});
