import { createPrivateKey, type KeyObject } from 'node:crypto';
import {
  SendNotificationRequestSchema,
  SendNotificationResponseSchema,
  type SendNotificationRequest,
  type SendNotificationResponse,
} from '@ctbs/shared';
import { SignJWT } from 'jose';
import { parsePositiveInt, requireEnv, type EnvMap } from '../db/config.js';

export const DEFAULT_NOTIFICATION_SCOPE = 'notification:send';
export const DEFAULT_NOTIFICATION_SEND_PATH = '/api/v1/notifications/send';
export const DEFAULT_SERVICE_TOKEN_ISSUER = 'core-api';
export const DEFAULT_SERVICE_TOKEN_AUDIENCE = 'notification';
export const DEFAULT_SERVICE_TOKEN_TTL_SECONDS = 60;
export const MAX_SERVICE_TOKEN_TTL_SECONDS = 60;
export const DEFAULT_NOTIFICATION_TIMEOUT_MS = 5_000;

export interface NotificationClientConfig {
  baseUrl: string;
  sendPath: string;
  privateKey: KeyObject;
  issuer: string;
  audience: string;
  tokenTtlSeconds: number;
  timeoutMs: number;
}

export interface NotificationSendOptions {
  requestId?: string;
}

export interface NotificationClient {
  sendNotification(
    payload: SendNotificationRequest,
    options?: NotificationSendOptions,
  ): Promise<SendNotificationResponse | null>;
}

const PKCS8_PRIVATE_PEM_REGEX =
  /^-----BEGIN PRIVATE KEY-----\r?\n(?:[a-zA-Z0-9+/=]+\r?\n)+-----END PRIVATE KEY-----$/;

/**
 * Parse and validate an Ed25519 PKCS8 private key PEM (supporting escaped \n sequences).
 */
export function loadServicePrivateKey(rawPem: string): KeyObject {
  try {
    const pem = rawPem.replace(/\\n/g, '\n').trim();
    if (!PKCS8_PRIVATE_PEM_REGEX.test(pem)) {
      throw new Error('Expected PKCS8 PEM');
    }
    const key = createPrivateKey(pem);
    if (key.type !== 'private' || key.asymmetricKeyType !== 'ed25519') {
      throw new Error('Expected Ed25519');
    }
    return key;
  } catch {
    throw new Error('Invalid SERVICE_TOKEN_PRIVATE_KEY: expected Ed25519 PKCS8 private PEM');
  }
}

function parseServiceBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid environment variable NOTIFICATION_SERVICE_URL: must be a valid URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      'Invalid environment variable NOTIFICATION_SERVICE_URL: must use http or https protocol',
    );
  }

  return parsed.origin + parsed.pathname.replace(/\/+$/, '');
}

/**
 * Load and fail-fast validate S2S Ed25519 client settings for calling services/notification.
 */
export function loadNotificationClientConfig(env: EnvMap = process.env): NotificationClientConfig {
  const rawBaseUrl = requireEnv(env, 'NOTIFICATION_SERVICE_URL');
  const baseUrl = parseServiceBaseUrl(rawBaseUrl);
  const rawPrivateKey = requireEnv(env, 'SERVICE_TOKEN_PRIVATE_KEY');
  const privateKey = loadServicePrivateKey(rawPrivateKey);

  const issuer = env.SERVICE_TOKEN_ISSUER?.trim() || DEFAULT_SERVICE_TOKEN_ISSUER;
  const audience = env.SERVICE_TOKEN_AUDIENCE?.trim() || DEFAULT_SERVICE_TOKEN_AUDIENCE;
  const sendPath = env.NOTIFICATION_SEND_PATH?.trim() || DEFAULT_NOTIFICATION_SEND_PATH;
  if (!sendPath.startsWith('/')) {
    throw new Error('Invalid environment variable NOTIFICATION_SEND_PATH: must start with "/"');
  }

  const timeoutMs = parsePositiveInt(
    env.NOTIFICATION_TIMEOUT_MS,
    DEFAULT_NOTIFICATION_TIMEOUT_MS,
    'NOTIFICATION_TIMEOUT_MS',
  );

  const tokenTtlSeconds = parsePositiveInt(
    env.SERVICE_TOKEN_TTL_SECONDS,
    DEFAULT_SERVICE_TOKEN_TTL_SECONDS,
    'SERVICE_TOKEN_TTL_SECONDS',
  );
  if (tokenTtlSeconds > MAX_SERVICE_TOKEN_TTL_SECONDS) {
    throw new Error(
      `Invalid environment variable SERVICE_TOKEN_TTL_SECONDS: must not exceed ${MAX_SERVICE_TOKEN_TTL_SECONDS} seconds`,
    );
  }

  return {
    baseUrl,
    sendPath,
    privateKey,
    issuer,
    audience,
    tokenTtlSeconds,
    timeoutMs,
  };
}

/**
 * Sign a short-lived (<= 60s) Ed25519 (EdDSA) service token matching services/notification verifier.
 */
export async function signServiceToken(
  config: Pick<NotificationClientConfig, 'privateKey' | 'issuer' | 'audience' | 'tokenTtlSeconds'>,
  scope: string = DEFAULT_NOTIFICATION_SCOPE,
  now: Date = new Date(),
): Promise<string> {
  if (config.privateKey.type !== 'private' || config.privateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('Expected Ed25519 private key');
  }
  if (
    !Number.isInteger(config.tokenTtlSeconds) ||
    config.tokenTtlSeconds < 1 ||
    config.tokenTtlSeconds > MAX_SERVICE_TOKEN_TTL_SECONDS
  ) {
    throw new Error(
      `Service token lifetime must be between 1 and ${MAX_SERVICE_TOKEN_TTL_SECONDS} seconds`,
    );
  }
  const trimmedScope = scope.trim();
  if (trimmedScope.length === 0) {
    throw new Error('Service token scope must be a non-empty string');
  }

  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + config.tokenTtlSeconds;

  return new SignJWT({ scope: trimmedScope })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(config.privateKey);
}

/**
 * Create an HTTP client that calls services/notification with an Ed25519 service token,
 * requestId correlation, and a strict AbortSignal timeout.
 */
export function createHttpNotificationClient(
  config: NotificationClientConfig,
  fetchImpl: typeof fetch = fetch,
): NotificationClient {
  const endpointUrl = `${config.baseUrl}${config.sendPath}`;

  return {
    async sendNotification(
      payload: SendNotificationRequest,
      options?: NotificationSendOptions,
    ): Promise<SendNotificationResponse | null> {
      const validatedPayload = SendNotificationRequestSchema.parse(payload);
      const token = await signServiceToken(config, DEFAULT_NOTIFICATION_SCOPE);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      if (options?.requestId) {
        headers['X-Request-Id'] = options.requestId;
      }

      let response: Response;
      try {
        response = await fetchImpl(endpointUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(validatedPayload),
          redirect: 'error',
          signal: AbortSignal.timeout(config.timeoutMs),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'TimeoutError') {
          throw new Error(`Notification service request timed out after ${config.timeoutMs}ms`);
        }
        throw new Error('Notification service request failed');
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`Notification service returned status ${response.status}`);
      }

      const rawText = await response.text();
      if (rawText.trim().length === 0) {
        return null;
      }

      try {
        const parsedJson: unknown = JSON.parse(rawText);
        const parsed = SendNotificationResponseSchema.safeParse(parsedJson);
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}
