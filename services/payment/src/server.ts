import type { Server } from 'node:http';
import { createDbClient } from './db/client.js';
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

export async function start(): Promise<Server> {
  const port = integerEnv('PAYMENT_PORT', 1, 65_535);
  const database = createDbClient(
    process.env.NODE_ENV === 'production' ? 'production' : 'development',
  );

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
