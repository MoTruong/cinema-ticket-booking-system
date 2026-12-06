import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { createHttpLogger, createLogger, NOTIFICATION_SERVICE_NAME } from './logger.js';

export interface NotificationHealthDependencies {
  database: { raw(query: string): PromiseLike<unknown> };
  checkSmtp(): Promise<void>;
  logger?: Logger;
}

export function createApp({
  database,
  checkSmtp,
  logger = createLogger(),
}: NotificationHealthDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(createHttpLogger(logger), helmet());
  app.get('/health', async (_request, response) => {
    try {
      await Promise.all([database.raw('select 1'), checkSmtp()]);
      response.status(200).json({ status: 'ok', service: NOTIFICATION_SERVICE_NAME });
    } catch {
      response.status(503).json({ status: 'unavailable', service: NOTIFICATION_SERVICE_NAME });
    }
  });
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Resource not found' } });
  });
  const onError: ErrorRequestHandler = (_error, req, res, next) => {
    if (res.headersSent) return next(new Error('Notification request failed'));
    logger.error({ requestId: req.id }, 'Notification request failed');
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
    });
  };
  app.use(onError);
  return app;
}
