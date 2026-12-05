export const USER_ROLES = ['guest', 'customer', 'staff', 'manager', 'admin'] as const;
export const AUTHENTICATED_ROLES = ['customer', 'staff', 'manager', 'admin'] as const;
export const CINEMA_SCOPED_ROLES = ['staff', 'manager'] as const;
export const REFRESH_REVOKED_REASONS = [
  'logout',
  'rotated',
  'reuse_detected',
  'password_changed',
  'account_locked',
] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type AuthenticatedRole = (typeof AUTHENTICATED_ROLES)[number];
export type CinemaScopedRole = (typeof CINEMA_SCOPED_ROLES)[number];
export type RefreshRevokedReason = (typeof REFRESH_REVOKED_REASONS)[number];

export type AuthErrorCode =
  | 'AUTH_MISSING_TOKEN'
  | 'AUTH_INVALID_TOKEN'
  | 'AUTH_TOKEN_EXPIRED'
  | 'AUTH_REFRESH_REUSE_DETECTED'
  | 'AUTH_FORBIDDEN_ROLE'
  | 'AUTH_CINEMA_SCOPE_REQUIRED'
  | 'AUTH_CINEMA_SCOPE_FORBIDDEN'
  | 'AUTH_CSRF_ORIGIN_FORBIDDEN';

export interface AuthPrincipal {
  userId: string;
  role: AuthenticatedRole;
  cinemaId: string | null;
  tokenId: string;
  expiresAt: Date;
}

export interface AccessTokenSubject {
  userId: string;
  role: AuthenticatedRole;
  cinemaId: string | null;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  replacedByTokenId: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: RefreshRevokedReason | null;
}

export interface AuthErrorResponse {
  error: {
    code: AuthErrorCode;
    message: string;
  };
}

/**
 * Domain error for authentication (401) and authorization (403) failures.
 * Produces safe public payloads without internal stack traces or secret details.
 */
export class AuthError extends Error {
  readonly statusCode: 401 | 403;
  readonly code: AuthErrorCode;
  readonly publicMessage: string;

  constructor(statusCode: 401 | 403, code: AuthErrorCode, publicMessage: string) {
    super(publicMessage);
    this.name = 'AuthError';
    this.statusCode = statusCode;
    this.code = code;
    this.publicMessage = publicMessage;
  }

  toResponseBody(): AuthErrorResponse {
    return {
      error: {
        code: this.code,
        message: this.publicMessage,
      },
    };
  }
}

/**
 * Type guard verifying a value is one of the authenticated DB-backed roles.
 */
export function isAuthenticatedRole(value: unknown): value is AuthenticatedRole {
  return typeof value === 'string' && (AUTHENTICATED_ROLES as readonly string[]).includes(value);
}

/**
 * Enforce the database invariant between role and cinemaId:
 * - staff / manager must belong to a non-empty cinemaId
 * - customer / admin must have cinemaId === null
 */
export function isValidRoleCinemaScope(role: AuthenticatedRole, cinemaId: string | null): boolean {
  if (role === 'staff' || role === 'manager') {
    return typeof cinemaId === 'string' && cinemaId.trim().length > 0;
  }
  return cinemaId === null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthPrincipal;
      scopedCinemaId?: string | null;
    }
  }
}
