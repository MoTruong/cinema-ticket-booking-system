import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler } from 'express';

export const API_KEY_HEADER = 'x-api-key';
export const API_KEY_PATTERN = /^[\x21-\x2b\x2d-\x7e]+$/;

function headerOccurrences(req: Request, name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < req.rawHeaders.length; index += 2) {
    if (req.rawHeaders[index]?.toLowerCase() === name) {
      values.push(req.rawHeaders[index + 1] ?? '');
    }
  }
  return values;
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** Build reusable S2S API-key authentication using fixed-length timing-safe digests. */
export function createApiKeyMiddleware(expectedApiKey: string): RequestHandler {
  if (typeof expectedApiKey !== 'string' || !API_KEY_PATTERN.test(expectedApiKey)) {
    throw new Error('Expected API key must be configured');
  }
  const expectedDigest = digest(expectedApiKey);

  return (req, res, next) => {
    const occurrences = headerOccurrences(req, API_KEY_HEADER);
    const provided = occurrences[0];
    const validShape =
      occurrences.length === 1 && typeof provided === 'string' && API_KEY_PATTERN.test(provided);
    const providedDigest = digest(validShape ? provided : '');
    const matches = timingSafeEqual(providedDigest, expectedDigest);

    if (!validShape || !matches) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Invalid service credentials' },
      });
      return;
    }
    next();
  };
}
