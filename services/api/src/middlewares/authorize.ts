import type { RequestHandler } from 'express';
import { AuthError, type AuthenticatedRole } from '../auth/types.js';

/**
 * Enforce role-based access control (RBAC) on protected routes.
 * Must run after authenticate middleware so req.auth is populated.
 */
export function authorize(...allowedRoles: AuthenticatedRole[]): RequestHandler {
  if (allowedRoles.length === 0) {
    throw new Error('authorize middleware requires at least one allowed role');
  }

  const allowedSet = new Set<AuthenticatedRole>(allowedRoles);

  return (req, res, next) => {
    if (!req.auth) {
      const err = new AuthError(401, 'AUTH_MISSING_TOKEN', 'Authentication required');
      res.status(err.statusCode).json(err.toResponseBody());
      return;
    }

    if (!allowedSet.has(req.auth.role)) {
      const err = new AuthError(
        403,
        'AUTH_FORBIDDEN_ROLE',
        'You do not have permission to perform this action',
      );
      res.status(err.statusCode).json(err.toResponseBody());
      return;
    }

    next();
  };
}
