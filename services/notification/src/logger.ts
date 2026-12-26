import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { pino, stdTimeFunctions, type DestinationStream, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';

export const NOTIFICATION_SERVICE_NAME = '@ctbs/notification';
export const REQUEST_ID_HEADER = 'x-request-id';

const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,128}$/;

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
  return randomUUID();
}

const sensitiveFields = [
  'authorization',
  'cookie',
  'password',
  'password_hash',
  'pass',
  'token',
  'token_hash',
  'accessToken',
  'refreshToken',
  'serviceToken',
  'guestManageToken',
  'guestManageUrl',
  'apiKey',
  'apiToken',
  'MAILTRAP_API_TOKEN',
  'secret',
  'databaseUrl',
];

const redactPaths = [
  ...sensitiveFields.flatMap((field) => [field, `*.${field}`]),
  'payload.guestManageToken',
  'payload.guestManageUrl',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["x-internal-api-key"]',
  'req.headers["api-token"]',
  'res.headers["set-cookie"]',
  '*.auth.pass',
];

export function createLogger(level = 'info', destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      base: { service: NOTIFICATION_SERVICE_NAME },
      timestamp: stdTimeFunctions.isoTime,
      redact: { paths: redactPaths, censor: '[REDACTED]' },
    },
    destination ?? process.stdout,
  );
}

export function createHttpLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId(req, res) {
      const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
      req.id = id;
      res.setHeader('X-Request-Id', id);
      return id;
    },
    wrapSerializers: false,
    serializers: {
      req: (req) => ({ method: req.method, path: req.url?.split('?')[0] }),
      res: (res) => ({ statusCode: res.statusCode }),
      err: () => ({ message: 'Request failed' }),
    },
    customProps: (req) => ({ requestId: req.id }),
    customLogLevel: (_req, res, err) =>
      err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
  });
}
