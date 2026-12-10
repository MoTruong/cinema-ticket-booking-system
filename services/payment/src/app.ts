import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { PaymentEnv } from './config/env.js';
import { createErrorHandler, notFoundHandler } from './errors.js';
import { createHttpLoggerMiddleware, createLogger } from './logger.js';
import { createHealthRouter, type HealthDatabase } from './routes/health.js';
import { createPaymentRouter, type PaymentRoutesOptions } from './payments/routes.js';

export interface CreateAppOptions {
  env: Pick<PaymentEnv, 'jsonBodyLimit' | 'logLevel'>;
  database: HealthDatabase;
  logger?: Logger;
  registerRoutes?: (app: Express) => void;
  paymentFlow?: PaymentRoutesOptions;
}

/** Create the Express application without opening a socket or connecting to PostgreSQL. */
export function createApp(options: CreateAppOptions): Express {
  const logger = options.logger ?? createLogger({ level: options.env.logLevel });
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(createHttpLoggerMiddleware(logger));
  app.use('/health', createHealthRouter(options.database));
  app.use(express.json({ limit: options.env.jsonBodyLimit }));
  app.use(express.urlencoded({ extended: false, limit: options.env.jsonBodyLimit }));
  if (options.paymentFlow) app.use('/payments', createPaymentRouter(options.paymentFlow));
  options.registerRoutes?.(app);
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
}
