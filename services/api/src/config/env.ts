import { z } from 'zod';

export const NODE_ENV_VALUES = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENV_VALUES)[number];

export const LOG_LEVEL_VALUES = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;
export type LogLevel = (typeof LOG_LEVEL_VALUES)[number];

export type TrustProxySetting = boolean | number;

export const DEFAULT_AUTH_LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX = 10;
export const DEFAULT_BOOKING_EXPIRATION_SWEEP_INTERVAL_MS = 30_000;

export interface ApiEnv {
  nodeEnv: NodeEnv;
  port: number;
  logLevel: LogLevel;
  corsOrigins: string[];
  apiPublicUrl?: string;
  jsonBodyLimit: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  authLoginRateLimitMax: number;
  trustProxy: TrustProxySetting;
  openApiSpecPath?: string;
}

function emptyToUndefined(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function parseStrictPositiveInt(
  raw: string | undefined,
  defaultValue: number,
  maxValue?: number,
): z.ZodType<number> {
  return z.preprocess(
    (val) => (typeof val === 'string' ? emptyToUndefined(val) : val),
    z
      .string()
      .optional()
      .transform((val, ctx): number => {
        if (val === undefined) {
          return defaultValue;
        }
        if (!/^\d+$/.test(val)) {
          ctx.addIssue({
            code: 'custom',
            message: 'must be a positive integer',
          });
          return z.NEVER;
        }
        const parsed = Number(val);
        if (!Number.isSafeInteger(parsed) || parsed < 1) {
          ctx.addIssue({
            code: 'custom',
            message: 'must be a positive integer',
          });
          return z.NEVER;
        }
        if (maxValue !== undefined && parsed > maxValue) {
          ctx.addIssue({
            code: 'custom',
            message: `must be between 1 and ${maxValue}`,
          });
          return z.NEVER;
        }
        return parsed;
      }),
  );
}

/**
 * Parse and strictly validate a comma-separated CORS_ORIGIN allowlist.
 * Rejects empty lists, wildcards ("*"), non-HTTP(S) protocols, and origins with paths/queries/credentials.
 */
export function parseCorsOriginList(raw: string): string[] {
  const parts = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (parts.length === 0) {
    throw new Error('must contain at least one valid origin');
  }

  const normalizedOrigins: string[] = [];
  const seen = new Set<string>();

  for (const entry of parts) {
    if (entry.includes('*')) {
      throw new Error('wildcard "*" is forbidden when credentials are enabled');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(entry);
    } catch {
      throw new Error('contains an invalid origin URL');
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('must use http: or https: protocol');
    }

    if (
      parsedUrl.username !== '' ||
      parsedUrl.password !== '' ||
      parsedUrl.pathname !== '/' ||
      parsedUrl.search !== '' ||
      parsedUrl.hash !== ''
    ) {
      throw new Error('origins must not include credentials, paths, queries, or hashes');
    }

    if (!seen.has(parsedUrl.origin)) {
      seen.add(parsedUrl.origin);
      normalizedOrigins.push(parsedUrl.origin);
    }
  }

  return normalizedOrigins;
}

function parseCorsOrigins(raw: unknown, ctx: z.RefinementCtx): string[] {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    ctx.addIssue({
      code: 'custom',
      message: 'is required and must contain at least one allowed origin',
    });
    return z.NEVER;
  }

  try {
    return parseCorsOriginList(raw);
  } catch (err) {
    ctx.addIssue({
      code: 'custom',
      message: err instanceof Error ? err.message : 'contains an invalid origin URL',
    });
    return z.NEVER;
  }
}

/**
 * Validate and normalize an HTTP(S) base URL (optional path prefix allowed, no credentials/query/hash).
 */
export function normalizePublicHttpBaseUrl(raw: string, fieldName = 'URL'): string {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(raw.trim());
  } catch {
    throw new Error(`${fieldName}: must be a valid URL`);
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error(`${fieldName}: must use http: or https: protocol`);
  }

  if (
    parsedUrl.username !== '' ||
    parsedUrl.password !== '' ||
    parsedUrl.search !== '' ||
    parsedUrl.hash !== ''
  ) {
    throw new Error(`${fieldName}: must not include credentials, queries, or hashes`);
  }

  return parsedUrl.origin + parsedUrl.pathname.replace(/\/+$/, '');
}

function parseOptionalPublicBaseUrl(raw: unknown, ctx: z.RefinementCtx): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    ctx.addIssue({
      code: 'custom',
      message: 'must be a valid http: or https: URL',
    });
    return z.NEVER;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  try {
    return normalizePublicHttpBaseUrl(trimmed);
  } catch (err) {
    const message =
      err instanceof Error ? err.message.replace(/^URL:\s*/, '') : 'must be a valid URL';
    ctx.addIssue({
      code: 'custom',
      message,
    });
    return z.NEVER;
  }
}

function parseTrustProxy(raw: unknown, ctx: z.RefinementCtx): TrustProxySetting {
  if (raw === undefined || (typeof raw === 'string' && raw.trim().length === 0)) {
    return false;
  }
  if (typeof raw !== 'string') {
    ctx.addIssue({
      code: 'custom',
      message: 'must be "true", "false", or a non-negative integer',
    });
    return z.NEVER;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  if (normalized === 'true') {
    return true;
  }
  if (/^\d+$/.test(normalized)) {
    const hops = Number(normalized);
    if (Number.isSafeInteger(hops) && hops > 0) {
      return hops;
    }
  }

  ctx.addIssue({
    code: 'custom',
    message: 'must be "true", "false", or a non-negative integer',
  });
  return z.NEVER;
}

const apiEnvSchema = z.object({
  NODE_ENV: z.preprocess(
    (val) => (typeof val === 'string' ? emptyToUndefined(val) : val),
    z.enum(NODE_ENV_VALUES).default('development'),
  ),
  API_PORT: parseStrictPositiveInt(undefined, 3000, 65_535),
  LOG_LEVEL: z.preprocess(
    (val) => (typeof val === 'string' ? emptyToUndefined(val) : val),
    z.enum(LOG_LEVEL_VALUES).default('info'),
  ),
  CORS_ORIGIN: z.unknown().optional().transform(parseCorsOrigins),
  API_PUBLIC_URL: z.unknown().optional().transform(parseOptionalPublicBaseUrl),
  JSON_BODY_LIMIT: z.preprocess(
    (val) => (typeof val === 'string' ? emptyToUndefined(val) : val),
    z
      .string()
      .regex(/^\d+(b|kb|mb)$/i, 'must match size format such as 100kb or 1mb')
      .default('100kb'),
  ),
  RATE_LIMIT_WINDOW_MS: parseStrictPositiveInt(undefined, 900_000),
  RATE_LIMIT_MAX: parseStrictPositiveInt(undefined, 300),
  TRUST_PROXY: z.unknown().optional().transform(parseTrustProxy),
  OPENAPI_SPEC_PATH: z.preprocess(
    (val) => (typeof val === 'string' ? emptyToUndefined(val) : val),
    z.string().min(1).optional(),
  ),
});

export interface SeatHoldPolicyConfig {
  holdTtlSeconds: number;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  maxActiveSeatsPerUser: number;
  maxActiveSeatsPerIp: number;
}

const seatHoldPolicySchema = z.object({
  SEAT_HOLD_TTL_SECONDS: parseStrictPositiveInt(undefined, 600, 3600),
  SEAT_HOLD_RATE_LIMIT_WINDOW_MS: parseStrictPositiveInt(undefined, 60_000),
  SEAT_HOLD_RATE_LIMIT_MAX: parseStrictPositiveInt(undefined, 20),
  SEAT_HOLD_MAX_ACTIVE_PER_USER: parseStrictPositiveInt(undefined, 8, 50),
  SEAT_HOLD_MAX_ACTIVE_PER_IP: parseStrictPositiveInt(undefined, 16, 100),
});

/**
 * Parse and validate seat-hold TTL, rate-limit, and anti-ghost-holding thresholds.
 */
export function parseSeatHoldPolicy(
  env: Record<string, string | undefined> = process.env,
): SeatHoldPolicyConfig {
  const result = seatHoldPolicySchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const field = issue.path.length > 0 ? issue.path.join('.') : 'env';
        return `${field}: ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid seat-hold policy configuration: ${details}`);
  }

  return {
    holdTtlSeconds: result.data.SEAT_HOLD_TTL_SECONDS,
    rateLimitWindowMs: result.data.SEAT_HOLD_RATE_LIMIT_WINDOW_MS,
    rateLimitMax: result.data.SEAT_HOLD_RATE_LIMIT_MAX,
    maxActiveSeatsPerUser: result.data.SEAT_HOLD_MAX_ACTIVE_PER_USER,
    maxActiveSeatsPerIp: result.data.SEAT_HOLD_MAX_ACTIVE_PER_IP,
  };
}

export interface BookingPolicyConfig {
  cancelMinHoursBeforeShowtime: number;
  createRateLimitWindowMs: number;
  createRateLimitMax: number;
  lookupRateLimitWindowMs: number;
  lookupRateLimitMax: number;
  checkInOpenMinutesBeforeShowtime: number;
  checkInRateLimitWindowMs: number;
  checkInRateLimitMax: number;
  guestManageGraceHoursAfterShowtime: number;
  expirationSweepIntervalMs: number;
  guestManageTokenSecret?: string;
}

const MIN_GUEST_MANAGE_SECRET_BYTES = 32;

function parseOptionalGuestManageTokenSecret(
  raw: unknown,
  ctx: z.RefinementCtx,
): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    ctx.addIssue({
      code: 'custom',
      message: 'must be a string of at least 32 UTF-8 bytes',
    });
    return z.NEVER;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (Buffer.byteLength(trimmed, 'utf8') < MIN_GUEST_MANAGE_SECRET_BYTES) {
    ctx.addIssue({
      code: 'custom',
      message: `must be at least ${MIN_GUEST_MANAGE_SECRET_BYTES} bytes`,
    });
    return z.NEVER;
  }
  return trimmed;
}

const bookingPolicySchema = z.object({
  BOOKING_CANCEL_MIN_HOURS: parseStrictPositiveInt(undefined, 2, 168),
  BOOKING_CREATE_RATE_LIMIT_WINDOW_MS: parseStrictPositiveInt(undefined, 60_000),
  BOOKING_CREATE_RATE_LIMIT_MAX: parseStrictPositiveInt(undefined, 15),
  BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS: parseStrictPositiveInt(undefined, 60_000),
  BOOKING_LOOKUP_RATE_LIMIT_MAX: parseStrictPositiveInt(undefined, 20),
  BOOKING_CHECK_IN_OPEN_MINUTES_BEFORE: parseStrictPositiveInt(undefined, 30, 1440),
  BOOKING_CHECK_IN_RATE_LIMIT_WINDOW_MS: parseStrictPositiveInt(undefined, 60_000),
  BOOKING_CHECK_IN_RATE_LIMIT_MAX: parseStrictPositiveInt(undefined, 60),
  BOOKING_GUEST_MANAGE_GRACE_HOURS: parseStrictPositiveInt(undefined, 24, 720),
  BOOKING_EXPIRATION_SWEEP_INTERVAL_MS: parseStrictPositiveInt(
    undefined,
    DEFAULT_BOOKING_EXPIRATION_SWEEP_INTERVAL_MS,
    3_600_000,
  ),
  BOOKING_GUEST_MANAGE_TOKEN_SECRET: z
    .unknown()
    .optional()
    .transform(parseOptionalGuestManageTokenSecret),
});

/**
 * Parse and validate booking cancellation cutoff, check-in window, guest token policy, and route rate-limit settings.
 */
export function parseBookingPolicy(
  env: Record<string, string | undefined> = process.env,
): BookingPolicyConfig {
  const result = bookingPolicySchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const field = issue.path.length > 0 ? issue.path.join('.') : 'env';
        return `${field}: ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid booking policy configuration: ${details}`);
  }

  return {
    cancelMinHoursBeforeShowtime: result.data.BOOKING_CANCEL_MIN_HOURS,
    createRateLimitWindowMs: result.data.BOOKING_CREATE_RATE_LIMIT_WINDOW_MS,
    createRateLimitMax: result.data.BOOKING_CREATE_RATE_LIMIT_MAX,
    lookupRateLimitWindowMs: result.data.BOOKING_LOOKUP_RATE_LIMIT_WINDOW_MS,
    lookupRateLimitMax: result.data.BOOKING_LOOKUP_RATE_LIMIT_MAX,
    checkInOpenMinutesBeforeShowtime: result.data.BOOKING_CHECK_IN_OPEN_MINUTES_BEFORE,
    checkInRateLimitWindowMs: result.data.BOOKING_CHECK_IN_RATE_LIMIT_WINDOW_MS,
    checkInRateLimitMax: result.data.BOOKING_CHECK_IN_RATE_LIMIT_MAX,
    guestManageGraceHoursAfterShowtime: result.data.BOOKING_GUEST_MANAGE_GRACE_HOURS,
    expirationSweepIntervalMs: result.data.BOOKING_EXPIRATION_SWEEP_INTERVAL_MS,
    ...(result.data.BOOKING_GUEST_MANAGE_TOKEN_SECRET !== undefined
      ? { guestManageTokenSecret: result.data.BOOKING_GUEST_MANAGE_TOKEN_SECRET }
      : {}),
  };
}

/**
 * Parse and validate API HTTP server environment variables fail-fast.
 */
export function parseApiEnv(env: Record<string, string | undefined> = process.env): ApiEnv {
  const effectiveEnv =
    emptyToUndefined(env.API_PORT) === undefined && emptyToUndefined(env.PORT) !== undefined
      ? { ...env, API_PORT: env.PORT }
      : env;

  const result = apiEnvSchema.safeParse(effectiveEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const field = issue.path.length > 0 ? issue.path.join('.') : 'env';
        return `${field}: ${issue.message}`;
      })
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${details}`);
  }

  const parsed = result.data;
  const rawAuthLoginRateLimitMax = emptyToUndefined(env.AUTH_LOGIN_RATE_LIMIT_MAX);
  let authLoginRateLimitMax = DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX;

  if (parsed.NODE_ENV === 'test' && rawAuthLoginRateLimitMax !== undefined) {
    const loginLimitResult = parseStrictPositiveInt(
      undefined,
      DEFAULT_AUTH_LOGIN_RATE_LIMIT_MAX,
    ).safeParse(rawAuthLoginRateLimitMax);
    if (!loginLimitResult.success) {
      const details = loginLimitResult.error.issues
        .map((issue) => `AUTH_LOGIN_RATE_LIMIT_MAX: ${issue.message}`)
        .join('; ');
      throw new Error(`Invalid API environment configuration: ${details}`);
    }
    authLoginRateLimitMax = loginLimitResult.data;
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.API_PORT,
    logLevel: parsed.LOG_LEVEL,
    corsOrigins: parsed.CORS_ORIGIN,
    ...(parsed.API_PUBLIC_URL !== undefined ? { apiPublicUrl: parsed.API_PUBLIC_URL } : {}),
    jsonBodyLimit: parsed.JSON_BODY_LIMIT,
    rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: parsed.RATE_LIMIT_MAX,
    authLoginRateLimitMax,
    trustProxy: parsed.TRUST_PROXY,
    ...(parsed.OPENAPI_SPEC_PATH !== undefined
      ? { openApiSpecPath: parsed.OPENAPI_SPEC_PATH }
      : {}),
  };
}
