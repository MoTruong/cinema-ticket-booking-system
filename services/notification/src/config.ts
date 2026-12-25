import { z } from 'zod';
import { loadServicePublicKey } from './service-auth.js';

const port = z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(65535));
const nonEmpty = z.string().trim().min(1);
const boundedInt = (min: number, max: number) =>
  z.string().trim().regex(/^\d+$/).transform(Number).pipe(z.int().min(min).max(max));
const optionalSecret = z
  .string()
  .optional()
  .transform((value) => value || undefined);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
      .default('info'),
    NOTIFICATION_PORT: port,
    SMTP_HOST: nonEmpty,
    SMTP_PORT: port,
    SMTP_FROM: z.email().max(255),
    SMTP_SECURE: z.stringbool({ truthy: ['true', '1'], falsy: ['false', '0'] }).default(false),
    SMTP_USER: optionalSecret,
    SMTP_PASSWORD: optionalSecret,
    SMTP_TIMEOUT_MS: boundedInt(500, 30_000).optional(),
    SMTP_HEALTH_CACHE_MS: boundedInt(0, 600_000).optional(),
    SERVICE_TOKEN_PUBLIC_KEY: nonEmpty,
    SERVICE_TOKEN_ISSUER: nonEmpty.default('core-api'),
    SERVICE_TOKEN_AUDIENCE: nonEmpty.default('notification'),
  })
  .refine((env) => Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASSWORD), {
    path: ['SMTP_USER', 'SMTP_PASSWORD'],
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
  return {
    nodeEnv: env.NODE_ENV,
    level: env.LOG_LEVEL,
    port: env.NOTIFICATION_PORT,
    smtpHealthCacheMs: env.SMTP_HEALTH_CACHE_MS ?? (env.NODE_ENV === 'production' ? 60_000 : 0),
    smtp: {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      from: env.SMTP_FROM,
      secure: env.SMTP_SECURE,
      requireTLS: env.NODE_ENV === 'production' || Boolean(env.SMTP_USER),
      timeoutMs: env.SMTP_TIMEOUT_MS ?? 5_000,
      auth:
        env.SMTP_USER && env.SMTP_PASSWORD
          ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
          : undefined,
    },
    serviceAuth: {
      key: loadServicePublicKey(env.SERVICE_TOKEN_PUBLIC_KEY),
      issuer: env.SERVICE_TOKEN_ISSUER,
      audience: env.SERVICE_TOKEN_AUDIENCE,
    },
  };
}
