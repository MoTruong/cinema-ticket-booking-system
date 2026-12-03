import express, { type Express } from 'express';

export const PAYMENT_SERVICE_NAME = '@ctbs/payment';

export interface HealthDatabase {
  raw(query: string): PromiseLike<unknown>;
}

export function createApp(database: HealthDatabase): Express {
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

  return app;
}
