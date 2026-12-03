import type { Server } from 'node:http';
import { createConnection } from 'node:net';
import knex, { type Knex } from 'knex';
import { NOTIFICATION_SERVICE_NAME, createApp } from './index.js';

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
      connectionString: requiredEnv('NOTIFICATION_DATABASE_URL'),
      ssl: booleanEnv('DB_SSL'),
      statement_timeout: integerEnv('DB_STATEMENT_TIMEOUT_MS', 1, 3_600_000),
    },
    pool: { min: poolMin, max: poolMax },
    acquireConnectionTimeout: 5_000,
  });
}

function checkSmtp(host: string, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    socket.setTimeout(3_000);
    socket.once('connect', () => {
      socket.end();
      resolve();
    });
    socket.once('timeout', () => socket.destroy(new Error('SMTP connection timed out')));
    socket.once('error', reject);
  });
}

export async function start(): Promise<Server> {
  const port = integerEnv('NOTIFICATION_PORT', 1, 65_535);
  const smtpHost = requiredEnv('SMTP_HOST');
  const smtpPort = integerEnv('SMTP_PORT', 1, 65_535);
  void requiredEnv('SMTP_FROM');
  const database = createDatabase();
  const smtpHealthCheck = (): Promise<void> => checkSmtp(smtpHost, smtpPort);

  try {
    await Promise.all([database.raw('select 1'), smtpHealthCheck()]);
    const server = createApp({ database, checkSmtp: smtpHealthCheck }).listen(
      port,
      '0.0.0.0',
      () => {
        process.stdout.write(
          `${JSON.stringify({ level: 'info', service: NOTIFICATION_SERVICE_NAME, port })}\n`,
        );
      },
    );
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
  console.error(JSON.stringify({ level: 'error', service: NOTIFICATION_SERVICE_NAME, message }));
  process.exitCode = 1;
});
