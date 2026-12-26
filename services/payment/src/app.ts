import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import type { Logger } from 'pino';
import type { PaymentEnv } from './config/env.js';
import { createErrorHandler, notFoundHandler } from './errors.js';
import { createHttpLoggerMiddleware, createLogger } from './logger.js';
import { createHealthRouter, type HealthDatabase } from './routes/health.js';
import { createPaymentRouter, type PaymentRoutesOptions } from './payments/routes.js';

export interface CreateAppOptions {
  env: Pick<PaymentEnv, 'jsonBodyLimit' | 'logLevel'> &
    Partial<Pick<PaymentEnv, 'checkoutOrigins' | 'trustProxy'>>;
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
  if (options.env.trustProxy !== undefined && options.env.trustProxy !== false) {
    app.set('trust proxy', options.env.trustProxy);
  }
  app.use(helmet());
  app.use(createHttpLoggerMiddleware(logger));
  app.use('/health', createHealthRouter(options.database));
  app.use(express.json({ limit: options.env.jsonBodyLimit }));
  app.use(express.urlencoded({ extended: false, limit: options.env.jsonBodyLimit }));
  app.use(
    '/payments/sessions/:id/checkout',
    cors({
      origin: options.env.checkoutOrigins ?? ['http://localhost:5173'],
      methods: ['POST', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-ID'],
    }),
  );
  if (options.paymentFlow) {
    app.locals.paymentDispatcher = options.paymentFlow.dispatcher;
    app.use('/payments', createPaymentRouter(options.paymentFlow));
  }
  options.registerRoutes?.(app);
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));
  return app;
}
