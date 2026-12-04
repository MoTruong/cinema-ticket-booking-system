import { randomUUID } from 'node:crypto';
import { SignJWT, decodeProtectedHeader, errors as joseErrors, jwtVerify } from 'jose';
import { ALLOWED_JWT_ALGORITHMS, type AuthConfig } from './config.js';
import {
  AuthError,
  isAuthenticatedRole,
  isValidRoleCinemaScope,
  type AccessTokenSubject,
  type AuthPrincipal,
} from './types.js';

export interface SignAccessTokenOptions {
  now?: Date;
  jti?: string;
}

export interface SignedAccessToken {
  token: string;
  jti: string;
  expiresAt: Date;
}

export interface VerifyAccessTokenOptions {
  currentDate?: Date;
}

/**
 * Extract the bearer token from an Authorization header.
 * Returns null if the header is missing, uses another scheme, or is malformed.
 */
export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }

  const trimmed = authorizationHeader.trim();
  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  if (!match) {
    return null;
  }

  return match[1] ?? null;
}

/**
 * Sign a short-lived (<= 15m) HS256 JWT access token with iss, aud, jti, role and cinemaId.
 */
export async function signAccessToken(
  subject: AccessTokenSubject,
  config: AuthConfig,
  options?: SignAccessTokenOptions,
): Promise<SignedAccessToken> {
  if (typeof subject.userId !== 'string' || subject.userId.trim().length === 0) {
    throw new Error('Cannot sign access token without a non-empty userId');
  }
  if (!isValidRoleCinemaScope(subject.role, subject.cinemaId)) {
    throw new Error(
      `Invalid role/cinemaId invariant for role "${subject.role}" when signing access token`,
    );
  }

  const now = options?.now ?? new Date();
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + config.accessTokenTtlSeconds;
  const jti = options?.jti ?? randomUUID();

  const token = await new SignJWT({
    role: subject.role,
    cinemaId: subject.cinemaId,
  })
    .setProtectedHeader({ alg: ALLOWED_JWT_ALGORITHMS[0], typ: 'JWT' })
    .setIssuer(config.jwtIssuer)
    .setAudience(config.jwtAudience)
    .setSubject(subject.userId)
    .setJti(jti)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(config.jwtSecret);

  return {
    token,
    jti,
    expiresAt: new Date(exp * 1000),
  };
}

/**
 * Verify an access token against strict HS256 whitelist, signature, iss, aud, exp and claims.
 */
export async function verifyAccessToken(
  token: string,
  config: AuthConfig,
  options?: VerifyAccessTokenOptions,
): Promise<AuthPrincipal> {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  let protectedHeader: { alg?: unknown };
  try {
    protectedHeader = decodeProtectedHeader(token);
  } catch {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  if (
    typeof protectedHeader.alg !== 'string' ||
    !(ALLOWED_JWT_ALGORITHMS as readonly string[]).includes(protectedHeader.alg)
  ) {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, config.jwtSecret, {
      algorithms: [...ALLOWED_JWT_ALGORITHMS],
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      currentDate: options?.currentDate,
    });
    payload = verified.payload as Record<string, unknown>;
  } catch (err) {
    if (err instanceof joseErrors.JWTExpired) {
      throw new AuthError(401, 'AUTH_TOKEN_EXPIRED', 'Access token has expired');
    }
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  const sub = payload.sub;
  const jti = payload.jti;
  const exp = payload.exp;
  const role = payload.role;
  const rawCinemaId = payload.cinemaId;

  if (
    typeof sub !== 'string' ||
    sub.trim().length === 0 ||
    typeof jti !== 'string' ||
    jti.trim().length === 0 ||
    typeof exp !== 'number' ||
    !Number.isFinite(exp) ||
    !isAuthenticatedRole(role)
  ) {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  let cinemaId: string | null;
  if (rawCinemaId === null) {
    cinemaId = null;
  } else if (typeof rawCinemaId === 'string') {
    const trimmedCinemaId = rawCinemaId.trim();
    if (trimmedCinemaId.length === 0) {
      throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
    }
    cinemaId = trimmedCinemaId;
  } else {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  if (!isValidRoleCinemaScope(role, cinemaId)) {
    throw new AuthError(401, 'AUTH_INVALID_TOKEN', 'Invalid access token');
  }

  return {
    userId: sub,
    role,
    cinemaId,
    tokenId: jti,
    expiresAt: new Date(exp * 1000),
  };
}
