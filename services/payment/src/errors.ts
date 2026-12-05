import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Resource not found' } });
};

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    logger.error(
      { err: error, requestId: req.id, method: req.method, path: req.originalUrl },
      'Unhandled server error',
    );
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
      ...(typeof req.id === 'string' ? { requestId: req.id } : {}),
    });
  };
}
