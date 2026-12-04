import type { Request, RequestHandler, Response } from 'express';
import { AuthError } from '../auth/types.js';

export type CinemaIdResolver = (
  req: Request,
) => string | null | undefined | Promise<string | null | undefined>;

export interface ScopeToCinemaOptions {
  paramName?: string;
  queryName?: string;
  bodyField?: string;
  resolveCinemaId?: CinemaIdResolver;
  requireTargetForScopedRoles?: boolean;
}

type TargetCinemaResolution = { kind: 'resolved'; cinemaId: string | null } | { kind: 'conflict' };

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function collectCandidateStrings(value: unknown, target: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      const normalized = normalizeOptionalString(item);
      if (normalized) {
        target.add(normalized);
      }
    }
    return;
  }
  const normalized = normalizeOptionalString(value);
  if (normalized) {
    target.add(normalized);
  }
}

async function extractTargetCinemaId(
  req: Request,
  options: ScopeToCinemaOptions,
): Promise<TargetCinemaResolution> {
  if (options.resolveCinemaId) {
    const resolved = await options.resolveCinemaId(req);
    return { kind: 'resolved', cinemaId: normalizeOptionalString(resolved) };
  }

  const paramName = options.paramName ?? 'cinemaId';
  const queryName = options.queryName ?? 'cinemaId';
  const bodyField = options.bodyField ?? 'cinemaId';

  const candidates = new Set<string>();
  collectCandidateStrings(req.params?.[paramName], candidates);
  collectCandidateStrings(req.query?.[queryName], candidates);

  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    const bodyRecord = req.body as Record<string, unknown>;
    collectCandidateStrings(bodyRecord[bodyField], candidates);
  }

  if (candidates.size > 1) {
    return { kind: 'conflict' };
  }

  const [singleCinemaId] = candidates;
  return { kind: 'resolved', cinemaId: singleCinemaId ?? null };
}

function sendScopeError(res: Response, err: AuthError): void {
  res.status(err.statusCode).json(err.toResponseBody());
}

/**
 * Confine staff and manager requests to their assigned cinemaId and inject req.scopedCinemaId.
 * Admin requests bypass cinema restrictions; customer and guest requests fail closed with 403/401.
 */
export function scopeToCinema(options: ScopeToCinemaOptions = {}): RequestHandler {
  const requireTargetForScopedRoles = options.requireTargetForScopedRoles === true;

  return async (req, res, next) => {
    try {
      const principal = req.auth;
      if (!principal) {
        sendScopeError(res, new AuthError(401, 'AUTH_MISSING_TOKEN', 'Authentication required'));
        return;
      }

      const target = await extractTargetCinemaId(req, options);
      if (target.kind === 'conflict') {
        sendScopeError(
          res,
          new AuthError(403, 'AUTH_CINEMA_SCOPE_FORBIDDEN', 'Conflicting cinema scope parameters'),
        );
        return;
      }

      if (principal.role === 'admin') {
        req.scopedCinemaId = target.cinemaId;
        next();
        return;
      }

      if (principal.role === 'staff' || principal.role === 'manager') {
        if (!principal.cinemaId) {
          sendScopeError(
            res,
            new AuthError(403, 'AUTH_CINEMA_SCOPE_REQUIRED', 'Assigned cinema scope is required'),
          );
          return;
        }

        if (target.cinemaId !== null && target.cinemaId !== principal.cinemaId) {
          sendScopeError(
            res,
            new AuthError(
              403,
              'AUTH_CINEMA_SCOPE_FORBIDDEN',
              'Access denied for the requested cinema',
            ),
          );
          return;
        }

        if (target.cinemaId === null && requireTargetForScopedRoles) {
          sendScopeError(
            res,
            new AuthError(403, 'AUTH_CINEMA_SCOPE_REQUIRED', 'Target cinemaId is required'),
          );
          return;
        }

        req.scopedCinemaId = principal.cinemaId;
        next();
        return;
      }

      sendScopeError(
        res,
        new AuthError(
          403,
          'AUTH_FORBIDDEN_ROLE',
          'You do not have permission to access cinema-scoped resources',
        ),
      );
    } catch (err) {
      next(err);
    }
  };
}
