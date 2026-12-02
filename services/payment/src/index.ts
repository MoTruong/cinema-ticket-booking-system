import express from 'express';
import knex from 'knex';

export const PAYMENT_SERVICE_NAME = '@ctbs/payment';

function requiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function requiredPort(name: string): number {
  const value = Number(requiredEnv(name));

  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }

  return value;
}

const port = requiredPort('PAYMENT_PORT');
const database = knex({
  client: 'pg',
  connection: requiredEnv('PAYMENT_DATABASE_URL'),
  pool: { min: 0, max: 5 },
  acquireConnectionTimeout: 5_000,
});
const app = express();

app.disable('x-powered-by');
app.get('/health', async (_request, response) => {
  try {
    await database.raw('select 1');
    response.status(200).json({ status: 'ok', service: PAYMENT_SERVICE_NAME });
  } catch {
    response.status(503).json({ status: 'unavailable', service: PAYMENT_SERVICE_NAME });
  }
});

async function start(): Promise<void> {
  await database.raw('select 1');
  const server = app.listen(port, '0.0.0.0', () => {
    process.stdout.write(
      `${JSON.stringify({ level: 'info', service: PAYMENT_SERVICE_NAME, port })}\n`,
    );
  });

  const shutdown = (): void => {
    server.close(() => {
      void database.destroy().finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown startup error';
  console.error(JSON.stringify({ level: 'error', service: PAYMENT_SERVICE_NAME, message }));
  void database.destroy().finally(() => process.exit(1));
});
