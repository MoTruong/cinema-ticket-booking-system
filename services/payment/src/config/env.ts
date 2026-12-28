import { z } from 'zod';
import { API_KEY_PATTERN } from '../middleware/api-key.js';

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

export const DEFAULT_PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS = 30_000;
export const DEFAULT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS = 10_000;
export const DEFAULT_WEBHOOK_MAX_ATTEMPTS = 5;

export interface PaymentEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  logLevel: LogLevel;
  jsonBodyLimit: string;
  internalApiKey: string;
  checkoutTokenSecret: string;
  webhookSecret: string;
  webhookMaxAgeSeconds: number;
  apiServiceUrl: string;
  webhookTimeoutMs: number;
  webhookRetrySweepIntervalMs: number;
  webhookMaxAttempts: number;
  sessionTtlSeconds: number;
  expirationSweepIntervalMs: number;
  checkoutOrigins: string[];
  checkoutRateLimit: number;
  trustProxy: TrustProxySetting;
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

function emptyToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

const positiveInteger = (defaultValue: number, maximum: number) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().max(maximum).default(defaultValue),
  );

const paymentEnvSchema = z
  .object({
    NODE_ENV: z.preprocess(
      emptyToUndefined,
      z.enum(['development', 'test', 'production']).default('development'),
    ),
    PAYMENT_PORT: positiveInteger(3001, 65_535),
    LOG_LEVEL: z.preprocess(emptyToUndefined, z.enum(LOG_LEVEL_VALUES).default('info')),
    JSON_BODY_LIMIT: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^\d+(b|kb|mb)$/i)
        .default('100kb'),
    ),
    INTERNAL_API_KEY: z.string().min(16).regex(API_KEY_PATTERN),
    PAYMENT_CHECKOUT_TOKEN_SECRET: z.string().refine((secret) => secret.trim().length >= 32, {
      message: 'must contain at least 32 non-padding characters',
    }),
    PAYMENT_WEBHOOK_SECRET: z.string().refine((secret) => secret.trim().length >= 32, {
      message: 'must contain at least 32 non-padding characters',
    }),
    PAYMENT_WEBHOOK_MAX_AGE_SECONDS: positiveInteger(300, 86_400),
    API_SERVICE_URL: z.preprocess(
      emptyToUndefined,
      z
        .url()
        .refine((value) => ['http:', 'https:'].includes(new URL(value).protocol))
        .default('http://api:3000'),
    ),
    PAYMENT_WEBHOOK_TIMEOUT_MS: positiveInteger(3000, 30_000),
    PAYMENT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS: positiveInteger(
      DEFAULT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS,
      3_600_000,
    ),
    PAYMENT_WEBHOOK_MAX_ATTEMPTS: positiveInteger(DEFAULT_WEBHOOK_MAX_ATTEMPTS, 20),
    PAYMENT_SESSION_TTL_SECONDS: positiveInteger(900, 86_400),
    PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS: positiveInteger(
      DEFAULT_PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS,
      3_600_000,
    ),
    PAYMENT_CHECKOUT_ORIGINS: z.preprocess(
      emptyToUndefined,
      z.string().default('http://localhost:5173'),
    ),
    PAYMENT_CHECKOUT_RATE_LIMIT: positiveInteger(20, 10_000),
    TRUST_PROXY: z.unknown().optional().transform(parseTrustProxy),
  })
  .superRefine((env, ctx) => {
    if (env.INTERNAL_API_KEY === env.PAYMENT_WEBHOOK_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_WEBHOOK_SECRET'],
        message: 'must be independent from INTERNAL_API_KEY',
      });
    }
    if (
      env.PAYMENT_CHECKOUT_TOKEN_SECRET === env.INTERNAL_API_KEY ||
      env.PAYMENT_CHECKOUT_TOKEN_SECRET === env.PAYMENT_WEBHOOK_SECRET
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_CHECKOUT_TOKEN_SECRET'],
        message: 'must be independent from other secrets',
      });
    }
    if (
      env.PAYMENT_CHECKOUT_ORIGINS.split(',').some((origin) => {
        try {
          return new URL(origin.trim()).origin !== origin.trim();
        } catch {
          return true;
        }
      })
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_CHECKOUT_ORIGINS'],
        message: 'must be a comma-separated list of origin URLs',
      });
    }
  });

/** Parse security-sensitive runtime configuration and fail closed on invalid values. */
export function parsePaymentEnv(env: Record<string, string | undefined> = process.env): PaymentEnv {
  const effectiveEnv =
    emptyToUndefined(env.PAYMENT_PORT) === undefined && emptyToUndefined(env.PORT) !== undefined
      ? { ...env, PAYMENT_PORT: env.PORT }
      : env;

  const result = paymentEnvSchema.safeParse(effectiveEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid payment environment configuration: ${details}`);
  }
  return {
    nodeEnv: result.data.NODE_ENV,
    port: result.data.PAYMENT_PORT,
    logLevel: result.data.LOG_LEVEL,
    jsonBodyLimit: result.data.JSON_BODY_LIMIT,
    internalApiKey: result.data.INTERNAL_API_KEY,
    checkoutTokenSecret: result.data.PAYMENT_CHECKOUT_TOKEN_SECRET,
    webhookSecret: result.data.PAYMENT_WEBHOOK_SECRET,
    webhookMaxAgeSeconds: result.data.PAYMENT_WEBHOOK_MAX_AGE_SECONDS,
    apiServiceUrl: result.data.API_SERVICE_URL.replace(/\/$/, ''),
    webhookTimeoutMs: result.data.PAYMENT_WEBHOOK_TIMEOUT_MS,
    webhookRetrySweepIntervalMs: result.data.PAYMENT_WEBHOOK_RETRY_SWEEP_INTERVAL_MS,
    webhookMaxAttempts: result.data.PAYMENT_WEBHOOK_MAX_ATTEMPTS,
    sessionTtlSeconds: result.data.PAYMENT_SESSION_TTL_SECONDS,
    expirationSweepIntervalMs: result.data.PAYMENT_EXPIRATION_SWEEP_INTERVAL_MS,
    checkoutOrigins: result.data.PAYMENT_CHECKOUT_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    checkoutRateLimit: result.data.PAYMENT_CHECKOUT_RATE_LIMIT,
    trustProxy: result.data.TRUST_PROXY,
  };
}
