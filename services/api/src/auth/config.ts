import type { CookieOptions } from 'express';
import { parseBooleanEnv, parsePositiveInt, requireEnv, type EnvMap } from '../db/config.js';

export const ALLOWED_JWT_ALGORITHMS = ['HS256'] as const;
export const ACCESS_TOKEN_TTL_SECONDS = 900;
export const MIN_JWT_SECRET_BYTES = 32;
export const DEFAULT_REFRESH_TOKEN_TTL_DAYS = 7;
export const DEFAULT_REFRESH_COOKIE_NAME = 'ctbs_refresh_token';
export const DEFAULT_REFRESH_COOKIE_PATH = '/api/v1/auth';
export const AUTH_COOKIE_SAME_SITE_VALUES = ['strict', 'lax', 'none'] as const;
export type AuthCookieSameSite = (typeof AUTH_COOKIE_SAME_SITE_VALUES)[number];

export interface AuthConfig {
  nodeEnv: string;
  jwtSecret: Uint8Array;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  cookieName: string;
  cookiePath: string;
  cookieSecure: boolean;
  cookieSameSite: AuthCookieSameSite;
  allowedOrigins: string[];
}

function parseAllowedOrigins(raw: string | undefined, nodeEnv: string): string[] {
  const effectiveRaw =
    raw === undefined || raw.trim() === ''
      ? nodeEnv === 'production'
        ? ''
        : 'http://localhost:5173'
      : raw;

  if (effectiveRaw.trim() === '') {
    throw new Error('Missing required environment variable: CORS_ORIGIN');
  }

  const origins = effectiveRaw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (origins.length === 0) {
    throw new Error('Invalid environment variable CORS_ORIGIN: must specify at least one origin');
  }

  return origins.map((entry) => {
    if (entry === '*') {
      throw new Error(
        'Invalid environment variable CORS_ORIGIN: wildcard "*" is forbidden when credentials are enabled',
      );
    }

    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(`Invalid environment variable CORS_ORIGIN: "${entry}" is not a valid URL`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(
        `Invalid environment variable CORS_ORIGIN: "${entry}" must use http or https`,
      );
    }

    return parsed.origin;
  });
}

/**
 * Load and fail-fast validate JWT, refresh cookie, and CORS origin configuration.
 */
export function loadAuthConfig(env: EnvMap = process.env): AuthConfig {
  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  const rawSecret = requireEnv(env, 'JWT_SECRET');
  const secretByteLength = Buffer.byteLength(rawSecret, 'utf8');
  if (secretByteLength < MIN_JWT_SECRET_BYTES) {
    throw new Error(
      `Invalid environment variable JWT_SECRET: must be at least ${MIN_JWT_SECRET_BYTES} bytes`,
    );
  }

  const jwtIssuer = requireEnv(env, 'JWT_ISSUER');
  const jwtAudience = requireEnv(env, 'JWT_AUDIENCE');

  const accessTokenTtlSeconds = parsePositiveInt(
    env.JWT_ACCESS_TTL_SECONDS,
    ACCESS_TOKEN_TTL_SECONDS,
    'JWT_ACCESS_TTL_SECONDS',
  );
  if (accessTokenTtlSeconds > ACCESS_TOKEN_TTL_SECONDS) {
    throw new Error(
      `Invalid environment variable JWT_ACCESS_TTL_SECONDS: must not exceed ${ACCESS_TOKEN_TTL_SECONDS} seconds (15 minutes)`,
    );
  }

  const refreshTokenTtlDays = parsePositiveInt(
    env.REFRESH_TOKEN_TTL_DAYS,
    DEFAULT_REFRESH_TOKEN_TTL_DAYS,
    'REFRESH_TOKEN_TTL_DAYS',
  );

  const cookieName = env.AUTH_COOKIE_NAME?.trim() || DEFAULT_REFRESH_COOKIE_NAME;
  if (/[\s;=,]/.test(cookieName)) {
    throw new Error(
      'Invalid environment variable AUTH_COOKIE_NAME: contains invalid cookie characters',
    );
  }

  const cookiePath = env.AUTH_COOKIE_PATH?.trim() || DEFAULT_REFRESH_COOKIE_PATH;
  if (!cookiePath.startsWith('/')) {
    throw new Error('Invalid environment variable AUTH_COOKIE_PATH: must start with "/"');
  }

  const cookieSecure = parseBooleanEnv(
    env.AUTH_COOKIE_SECURE,
    nodeEnv === 'production',
    'AUTH_COOKIE_SECURE',
  );
  if (nodeEnv === 'production' && !cookieSecure) {
    throw new Error('Invalid environment variable AUTH_COOKIE_SECURE: must be true in production');
  }

  const rawSameSite = env.AUTH_COOKIE_SAME_SITE?.trim().toLowerCase();
  const cookieSameSite: AuthCookieSameSite =
    rawSameSite === undefined || rawSameSite === ''
      ? 'strict'
      : (AUTH_COOKIE_SAME_SITE_VALUES as readonly string[]).includes(rawSameSite)
        ? (rawSameSite as AuthCookieSameSite)
        : (() => {
            throw new Error(
              'Invalid environment variable AUTH_COOKIE_SAME_SITE: must be "strict", "lax", or "none"',
            );
          })();

  if (cookieSameSite === 'none' && !cookieSecure) {
    throw new Error(
      'Invalid environment variable AUTH_COOKIE_SAME_SITE: "none" requires AUTH_COOKIE_SECURE=true',
    );
  }

  const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGIN, nodeEnv);

  return {
    nodeEnv,
    jwtSecret: new TextEncoder().encode(rawSecret),
    jwtIssuer,
    jwtAudience,
    accessTokenTtlSeconds,
    refreshTokenTtlDays,
    cookieName,
    cookiePath,
    cookieSecure,
    cookieSameSite,
    allowedOrigins,
  };
}

/**
 * Cookie attributes for issuing a rotated HttpOnly refresh token.
 */
export function buildRefreshCookieOptions(config: AuthConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: config.cookiePath,
    maxAge: config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  };
}

/**
 * Cookie attributes for clearing the refresh token cookie on logout or reuse detection.
 */
export function buildClearRefreshCookieOptions(config: AuthConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: config.cookiePath,
  };
}
