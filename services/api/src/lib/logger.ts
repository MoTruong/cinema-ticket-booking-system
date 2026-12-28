import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import { pino, stdTimeFunctions, type DestinationStream, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { LogLevel } from '../config/env.js';

export const API_SERVICE_NAME = '@ctbs/api';
export const REQUEST_ID_HEADER = 'x-request-id';

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,128}$/;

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
  '*.accessToken',
  '*.refreshToken',
  '*.checkoutToken',
  '*.paymentCheckoutToken',
  '*.ticketQrCode',
  '*.*.password',
  '*.*.token',
  'req.body.password',
  'req.body.newPassword',
  'req.body.currentPassword',
  'req.body.token',
  'guestManageToken',
  'guestManageUrl',
  '*.guestManageToken',
  '*.guestManageUrl',
  'req.body.guestManageToken',
  'payload.guestManageToken',
  'payload.guestManageUrl',
  '*.token_hash',
  '*.apiKey',
  '*.secret',
] as const;

export interface CreateLoggerOptions {
  level?: LogLevel;
  destination?: DestinationStream;
}

/**
 * Validate an incoming X-Request-Id header or generate a safe UUID v4 fallback.
 */
export function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (SAFE_REQUEST_ID_REGEX.test(trimmed)) {
      return trimmed;
    }
  }
  return crypto.randomUUID();
}

/**
 * Create a structured JSON Pino logger with secret redaction and service metadata.
 */
export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const pinoOptions = {
    level: options.level ?? 'info',
    base: { service: API_SERVICE_NAME },
    timestamp: stdTimeFunctions.isoTime,
    redact: {
      paths: [...LOG_REDACT_PATHS],
      censor: '[REDACTED]',
    },
  };

  return options.destination ? pino(pinoOptions, options.destination) : pino(pinoOptions);
}

/**
 * Attach X-Request-Id propagation and structured pino-http request logging.
 */
export function createHttpLoggerMiddleware(logger: Logger): RequestHandler[] {
  const requestIdMiddleware: RequestHandler = (req, res, next) => {
    const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    req.id = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  };

  const httpLogger = pinoHttp({
    logger,
    genReqId: (req) => {
      const existing = req.id;
      if (typeof existing === 'string' && existing.length > 0) {
        return existing;
      }
      return resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    },
    customAttributeKeys: {
      reqId: 'requestId',
    },
    customProps: (req) => ({ requestId: req.id }),
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) {
        return 'error';
      }
      if (res.statusCode >= 400) {
        return 'warn';
      }
      return 'info';
    },
  });

  return [requestIdMiddleware, httpLogger];
}
