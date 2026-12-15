import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import { pino, stdTimeFunctions, type DestinationStream, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { LogLevel } from './config/env.js';

export const PAYMENT_SERVICE_NAME = '@ctbs/payment';
export const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID = /^[a-zA-Z0-9._-]{1,128}$/;

export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["x-internal-api-key"]',
  'req.headers["x-webhook-signature"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.password_hash',
  '*.token',
  '*.checkoutToken',
  '*.jwt',
  '*.apiKey',
  '*.secret',
  '*.webhookSecret',
  '*.signature',
  '*.connectionString',
  '*.databaseUrl',
] as const;

export function resolveRequestId(value: string | string[] | undefined): string {
  const candidate = Array.isArray(value) ? undefined : value?.trim();
  return candidate !== undefined && SAFE_REQUEST_ID.test(candidate)
    ? candidate
    : crypto.randomUUID();
}

export function createLogger(
  options: { level?: LogLevel; destination?: DestinationStream } = {},
): Logger {
  const config = {
    level: options.level ?? 'info',
    base: { service: PAYMENT_SERVICE_NAME },
    timestamp: stdTimeFunctions.isoTime,
    redact: { paths: [...LOG_REDACT_PATHS], censor: '[REDACTED]' },
  };
  return options.destination ? pino(config, options.destination) : pino(config);
}

export function createHttpLoggerMiddleware(logger: Logger): RequestHandler[] {
  const requestId: RequestHandler = (req, res, next) => {
    req.id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    res.setHeader('X-Request-Id', req.id);
    next();
  };
  return [
    requestId,
    pinoHttp({
      logger,
      wrapSerializers: false,
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url?.split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
        err: () => ({ type: 'HttpRequestError' }),
      },
      genReqId: (req) => req.id ?? resolveRequestId(req.headers[REQUEST_ID_HEADER]),
      customAttributeKeys: { reqId: 'requestId' },
      customProps: (req) => ({ requestId: req.id }),
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
    }),
  ];
}
