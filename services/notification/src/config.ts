import { z } from 'zod';
import { loadServicePublicKey } from './service-auth.js';

const port = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535));
const nonEmpty = z.string().trim().min(1);
const boundedInt = (min: number, max: number) =>
  z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.int().min(min).max(max));
const optionalNonEmpty = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  });
const optionalSecret = z
  .string()
  .optional()
  .transform((value) => value || undefined);
const optionalHttpsBaseUrl = z
  .string()
  .optional()
  .transform((value, ctx) => {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'must be a valid https URL' });
      return z.NEVER;
    }
    if (
      parsed.protocol !== 'https:' ||
      parsed.username !== '' ||
      parsed.password !== '' ||
      parsed.search !== '' ||
      parsed.hash !== ''
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'must be an https URL without credentials, query, or hash',
      });
      return z.NEVER;
    }
    return trimmed.replace(/\/+$/, '');
  });

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
      .default('info'),
    NOTIFICATION_PORT: port,
    EMAIL_TRANSPORT: z.enum(['smtp', 'mailtrap_sandbox']).default('smtp'),
    SMTP_HOST: optionalNonEmpty,
    SMTP_PORT: optionalNonEmpty,
    SMTP_FROM: z.email().max(255),
    SMTP_SECURE: z.stringbool({ truthy: ['true', '1'], falsy: ['false', '0'] }).default(false),
    SMTP_USER: optionalSecret,
    SMTP_PASSWORD: optionalSecret,
    SMTP_TIMEOUT_MS: boundedInt(500, 30_000).optional(),
    SMTP_HEALTH_CACHE_MS: boundedInt(0, 600_000).optional(),
    MAILTRAP_API_TOKEN: optionalNonEmpty,
    MAILTRAP_INBOX_ID: optionalNonEmpty,
    MAILTRAP_API_BASE_URL: optionalHttpsBaseUrl,
    SERVICE_TOKEN_PUBLIC_KEY: nonEmpty,
    SERVICE_TOKEN_ISSUER: nonEmpty.default('core-api'),
    SERVICE_TOKEN_AUDIENCE: nonEmpty.default('notification'),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === 'smtp') {
      if (!env.SMTP_HOST) {
        ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'required for smtp' });
      }
      if (!env.SMTP_PORT || !port.safeParse(env.SMTP_PORT).success) {
        ctx.addIssue({ code: 'custom', path: ['SMTP_PORT'], message: 'invalid port' });
      }
      if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_USER', 'SMTP_PASSWORD'],
          message: 'must be provided together',
        });
      }
    } else {
      if (!env.MAILTRAP_API_TOKEN) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAILTRAP_API_TOKEN'],
          message: 'required for mailtrap_sandbox',
        });
      }
      if (!env.MAILTRAP_INBOX_ID || !/^[1-9]\d*$/.test(env.MAILTRAP_INBOX_ID)) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAILTRAP_INBOX_ID'],
          message: 'must be a positive integer',
        });
      }
    }
  });

export function parseNotificationEnv(input: NodeJS.ProcessEnv = process.env) {
  const hasNotificationPort =
    typeof input.NOTIFICATION_PORT === 'string' && input.NOTIFICATION_PORT.trim().length > 0;
  const hasFallbackPort = typeof input.PORT === 'string' && input.PORT.trim().length > 0;
  const effectiveInput =
    !hasNotificationPort && hasFallbackPort ? { ...input, NOTIFICATION_PORT: input.PORT } : input;

  const result = schema.safeParse(effectiveInput);
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join('/'));
    throw new Error(`Invalid Notification environment: ${fields.join(', ')}`);
  }
  const env = result.data;
  const timeoutMs = env.SMTP_TIMEOUT_MS ?? 5_000;
  return {
    nodeEnv: env.NODE_ENV,
    level: env.LOG_LEVEL,
    port: env.NOTIFICATION_PORT,
    emailTransport: env.EMAIL_TRANSPORT,
    smtpHealthCacheMs: env.SMTP_HEALTH_CACHE_MS ?? (env.NODE_ENV === 'production' ? 60_000 : 0),
    smtp:
      env.EMAIL_TRANSPORT === 'smtp'
        ? {
            host: env.SMTP_HOST!,
            port: Number(env.SMTP_PORT),
            from: env.SMTP_FROM,
            secure: env.SMTP_SECURE,
            requireTLS: env.NODE_ENV === 'production' || Boolean(env.SMTP_USER),
            timeoutMs,
            auth:
              env.SMTP_USER && env.SMTP_PASSWORD
                ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
                : undefined,
          }
        : undefined,
    mailtrap:
      env.EMAIL_TRANSPORT === 'mailtrap_sandbox'
        ? {
            apiBaseUrl: env.MAILTRAP_API_BASE_URL ?? 'https://sandbox.api.mailtrap.io',
            inboxId: env.MAILTRAP_INBOX_ID!,
            apiToken: env.MAILTRAP_API_TOKEN!,
            from: env.SMTP_FROM,
            timeoutMs,
          }
        : undefined,
    serviceAuth: {
      key: loadServicePublicKey(env.SERVICE_TOKEN_PUBLIC_KEY),
      issuer: env.SERVICE_TOKEN_ISSUER,
      audience: env.SERVICE_TOKEN_AUDIENCE,
    },
  };
}
