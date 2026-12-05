import express, { type Express } from 'express';

export const NOTIFICATION_SERVICE_NAME = '@ctbs/notification';

export interface NotificationHealthDependencies {
  database: { raw(query: string): PromiseLike<unknown> };
  checkSmtp(): Promise<void>;
}

export function createApp({ database, checkSmtp }: NotificationHealthDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.get('/health', async (_request, response) => {
    try {
      await Promise.all([database.raw('select 1'), checkSmtp()]);
      response.status(200).json({ status: 'ok', service: NOTIFICATION_SERVICE_NAME });
    } catch {
      response.status(503).json({ status: 'unavailable', service: NOTIFICATION_SERVICE_NAME });
    }
  });

  return app;
}
