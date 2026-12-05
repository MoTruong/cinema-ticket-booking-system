import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Resource not found' } });
};

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (res.headersSent) {
      next(new Error('Payment request failed'));
      return;
    }
    const parserError = typeof error === 'object' && error !== null ? error.type : undefined;
    if (parserError === 'entity.parse.failed' || parserError === 'entity.too.large') {
      const tooLarge = parserError === 'entity.too.large';
      res.status(tooLarge ? 413 : 400).json({
        error: tooLarge
          ? { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds maximum allowed size' }
          : { code: 'INVALID_JSON', message: 'Malformed JSON request body' },
      });
      return;
    }
    logger.error({ requestId: req.id, method: req.method }, 'Unhandled server error');
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
      ...(typeof req.id === 'string' ? { requestId: req.id } : {}),
    });
  };
}
