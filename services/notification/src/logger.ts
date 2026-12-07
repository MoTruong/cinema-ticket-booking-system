import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { pino, stdTimeFunctions, type DestinationStream, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';

export const NOTIFICATION_SERVICE_NAME = '@ctbs/notification';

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
  'apiKey',
  'secret',
  'databaseUrl',
];

const redactPaths = [
  ...sensitiveFields.flatMap((field) => [field, `*.${field}`]),
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["x-internal-api-key"]',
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
      const header = req.headers['x-request-id'];
      const id =
        typeof header === 'string' && /^[a-z0-9._-]{1,128}$/i.test(header) ? header : randomUUID();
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
