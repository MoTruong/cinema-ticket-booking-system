import type { ValidationIssue } from '@ctbs/shared';
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import type { Logger } from 'pino';

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: ValidationIssue[];
  };
  requestId?: string;
}

interface DuckTypedClientError {
  statusCode: number;
  code: string;
  publicMessage: string;
  details?: ValidationIssue[];
}

interface BodyParserLikeError {
  type?: unknown;
  status?: unknown;
  statusCode?: unknown;
}

/**
 * Operational application error with safe public code and message.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly publicMessage: string;
  readonly details?: ValidationIssue[];

  constructor(
    statusCode: number,
    code: string,
    publicMessage: string,
    details?: ValidationIssue[],
  ) {
    super(publicMessage);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.publicMessage = publicMessage;
    if (details !== undefined) {
      this.details = details;
    }
  }

  toResponseBody(requestId?: string): ApiErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.publicMessage,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
      ...(requestId !== undefined ? { requestId } : {}),
    };
  }
}

/**
 * Extract the correlation requestId attached to the request or response headers.
 */
export function getRequestId(req: Request, res: Response): string | undefined {
  if (typeof req.id === 'string' && req.id.length > 0) {
    return req.id;
  }
  const headerValue = res.getHeader('X-Request-Id');
  if (typeof headerValue === 'string' && headerValue.length > 0) {
    return headerValue;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDuckTypedClientError(err: unknown): err is DuckTypedClientError {
  if (!isRecord(err)) {
    return false;
  }
  return (
    typeof err.statusCode === 'number' &&
    Number.isInteger(err.statusCode) &&
    err.statusCode >= 400 &&
    err.statusCode < 500 &&
    typeof err.code === 'string' &&
    err.code.length > 0 &&
    typeof err.publicMessage === 'string' &&
    err.publicMessage.length > 0
  );
}

function isPayloadTooLargeError(err: unknown): boolean {
  if (!isRecord(err)) {
    return false;
  }
  const bodyErr = err as BodyParserLikeError;
  return (
    bodyErr.type === 'entity.too.large' || bodyErr.status === 413 || bodyErr.statusCode === 413
  );
}

function isMalformedJsonError(err: unknown): boolean {
  if (!isRecord(err)) {
    return false;
  }
  const bodyErr = err as BodyParserLikeError;
  return (
    bodyErr.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && (bodyErr.status === 400 || bodyErr.statusCode === 400))
  );
}

function buildErrorBody(
  code: string,
  message: string,
  requestId?: string,
  details?: ValidationIssue[],
): ApiErrorResponse {
  return {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
    ...(requestId !== undefined ? { requestId } : {}),
  };
}

/**
 * Forward unmatched routes to the global error handler as 404 ROUTE_NOT_FOUND.
 */
export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'ROUTE_NOT_FOUND', 'Resource not found'));
};

/**
 * Global Express 5 error handler returning safe JSON payloads without stack trace leaks.
 */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(req, res);

    if (err instanceof AppError) {
      res.status(err.statusCode).json(err.toResponseBody(requestId));
      return;
    }

    if (isDuckTypedClientError(err)) {
      const details = Array.isArray(err.details) ? err.details : undefined;
      res
        .status(err.statusCode)
        .json(buildErrorBody(err.code, err.publicMessage, requestId, details));
      return;
    }

    if (isPayloadTooLargeError(err)) {
      res
        .status(413)
        .json(
          buildErrorBody(
            'PAYLOAD_TOO_LARGE',
            'Request body exceeds maximum allowed size',
            requestId,
          ),
        );
      return;
    }

    if (isMalformedJsonError(err)) {
      res
        .status(400)
        .json(buildErrorBody('INVALID_JSON', 'Malformed JSON request body', requestId));
      return;
    }

    logger.error(
      {
        err,
        requestId,
        method: req.method,
        path: req.originalUrl,
      },
      'Unhandled server error',
    );

    res
      .status(500)
      .json(buildErrorBody('INTERNAL_SERVER_ERROR', 'Internal server error', requestId));
  };
}
