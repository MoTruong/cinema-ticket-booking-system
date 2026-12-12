import { generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { jwtVerify } from 'jose';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createHttpNotificationClient,
  loadNotificationClientConfig,
  loadServicePrivateKey,
  signServiceToken,
} from '../src/lib/notification-client.js';

const { privateKey: edPrivateKey, publicKey: edPublicKey } = generateKeyPairSync('ed25519');
const ED_PRIVATE_PEM = edPrivateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

describe('@ctbs/api Ed25519 notification client', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.close(() => resolve());
          }),
      ),
    );
  });

  it('loadServicePrivateKey parses literal and escaped-newline Ed25519 PKCS8 PEMs', () => {
    const fromLiteral = loadServicePrivateKey(ED_PRIVATE_PEM);
    const fromEscaped = loadServicePrivateKey(ED_PRIVATE_PEM.replaceAll('\n', '\\n'));

    expect(fromLiteral.type).toBe('private');
    expect(fromLiteral.asymmetricKeyType).toBe('ed25519');
    expect(fromEscaped.type).toBe('private');
    expect(fromEscaped.asymmetricKeyType).toBe('ed25519');
  });

  it('loadServicePrivateKey rejects malformed PEMs and non-Ed25519 keys without leaking secrets', () => {
    const ecPrivatePem = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();

    expect(() => loadServicePrivateKey('super-secret-invalid-key')).toThrow(
      'Invalid SERVICE_TOKEN_PRIVATE_KEY: expected Ed25519 PKCS8 private PEM',
    );
    try {
      loadServicePrivateKey('super-secret-invalid-key');
    } catch (err) {
      expect((err as Error).message).not.toContain('super-secret-invalid-key');
    }

    expect(() => loadServicePrivateKey(ecPrivatePem)).toThrow(
      'Invalid SERVICE_TOKEN_PRIVATE_KEY: expected Ed25519 PKCS8 private PEM',
    );
  });

  it('loadNotificationClientConfig loads defaults and validates required env variables fail-fast', () => {
    const config = loadNotificationClientConfig({
      NOTIFICATION_SERVICE_URL: 'http://notification:3002/',
      SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
    });

    expect(config.baseUrl).toBe('http://notification:3002');
    expect(config.sendPath).toBe('/api/v1/notifications/send');
    expect(config.issuer).toBe('core-api');
    expect(config.audience).toBe('notification');
    expect(config.tokenTtlSeconds).toBe(60);
    expect(config.timeoutMs).toBe(5000);

    expect(() =>
      loadNotificationClientConfig({
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    ).toThrow(/NOTIFICATION_SERVICE_URL/);

    expect(() =>
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: 'ftp://notification:3002',
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    ).toThrow(/NOTIFICATION_SERVICE_URL/);

    expect(() =>
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: 'http://notification:3002',
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
        SERVICE_TOKEN_TTL_SECONDS: '61',
      }),
    ).toThrow(/SERVICE_TOKEN_TTL_SECONDS/);

    expect(() =>
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: 'http://notification:3002',
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
        NOTIFICATION_SEND_PATH: 'no-leading-slash',
      }),
    ).toThrow(/NOTIFICATION_SEND_PATH/);
  });

  it('signServiceToken issues an EdDSA JWT with <= 60s TTL, issuer, audience, and scope', async () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const token = await signServiceToken(
      {
        privateKey: edPrivateKey,
        issuer: 'core-api',
        audience: 'notification',
        tokenTtlSeconds: 60,
      },
      'notification:send',
      now,
    );

    const verified = await jwtVerify(token, edPublicKey, {
      algorithms: ['EdDSA'],
      issuer: 'core-api',
      audience: 'notification',
      currentDate: new Date('2026-12-10T12:00:30Z'),
    });

    expect(verified.protectedHeader.alg).toBe('EdDSA');
    expect(verified.payload.iss).toBe('core-api');
    expect(verified.payload.aud).toBe('notification');
    expect(verified.payload.scope).toBe('notification:send');
    expect((verified.payload.exp ?? 0) - (verified.payload.iat ?? 0)).toBe(60);
  });

  it('signServiceToken rejects invalid key types, TTL > 60s, and empty scopes', async () => {
    const ecPrivateKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;

    await expect(
      signServiceToken(
        {
          privateKey: ecPrivateKey,
          issuer: 'core-api',
          audience: 'notification',
          tokenTtlSeconds: 60,
        },
        'notification:send',
      ),
    ).rejects.toThrow(/Ed25519/);

    await expect(
      signServiceToken(
        {
          privateKey: edPrivateKey,
          issuer: 'core-api',
          audience: 'notification',
          tokenTtlSeconds: 61,
        },
        'notification:send',
      ),
    ).rejects.toThrow(/between 1 and 60/);

    await expect(
      signServiceToken(
        {
          privateKey: edPrivateKey,
          issuer: 'core-api',
          audience: 'notification',
          tokenTtlSeconds: 60,
        },
        '   ',
      ),
    ).rejects.toThrow(/scope/);
  });

  it('createHttpNotificationClient sends Ed25519 Bearer token, X-Request-Id, and JSON body', async () => {
    const received: Array<{
      path: string | undefined;
      auth: string | undefined;
      requestId: string | undefined;
      body: unknown;
    }> = [];

    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        received.push({
          path: req.url,
          auth: req.headers.authorization,
          requestId: req.headers['x-request-id'] as string | undefined,
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
        });
        res.statusCode = 202;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            notificationId: '550e8400-e29b-41d4-a716-446655440000',
            status: 'queued',
          }),
        );
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    servers.push(server);

    const address = server.address() as AddressInfo;
    const client = createHttpNotificationClient(
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: `http://127.0.0.1:${address.port}`,
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    );

    const ack = await client.sendNotification(
      {
        type: 'email_verification',
        recipientEmail: 'customer@example.com',
        recipientName: 'Nguyen Van A',
        payload: { verificationUrl: 'http://localhost:5173/verify-email?token=abc' },
      },
      { requestId: 'req-trace-123' },
    );

    expect(ack).toEqual({
      notificationId: '550e8400-e29b-41d4-a716-446655440000',
      status: 'queued',
    });
    expect(received).toHaveLength(1);
    expect(received[0]?.path).toBe('/api/v1/notifications/send');
    expect(received[0]?.requestId).toBe('req-trace-123');
    expect(received[0]?.auth).toMatch(/^Bearer /);

    const rawToken = received[0]?.auth?.slice('Bearer '.length) ?? '';
    const verified = await jwtVerify(rawToken, edPublicKey, {
      algorithms: ['EdDSA'],
      issuer: 'core-api',
      audience: 'notification',
    });
    expect(verified.payload.scope).toBe('notification:send');
  });

  it('createHttpNotificationClient throws sanitized error on non-2xx HTTP status', async () => {
    const server = http.createServer((_req, res) => {
      res.statusCode = 502;
      res.end('upstream error');
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    servers.push(server);

    const address = server.address() as AddressInfo;
    const client = createHttpNotificationClient(
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: `http://127.0.0.1:${address.port}`,
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    );

    await expect(
      client.sendNotification({
        type: 'password_reset',
        recipientEmail: 'customer@example.com',
        recipientName: 'Nguyen Van A',
        payload: { resetUrl: 'http://localhost:5173/reset-password?token=abc' },
      }),
    ).rejects.toThrow('Notification service returned status 502');
  });

  it('createHttpNotificationClient aborts with timeout error when notification service hangs', async () => {
    const server = http.createServer((_req, _res) => {
      // Intentionally hang past client timeout
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    servers.push(server);

    const address = server.address() as AddressInfo;
    const client = createHttpNotificationClient(
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: `http://127.0.0.1:${address.port}`,
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
        NOTIFICATION_TIMEOUT_MS: '50',
      }),
    );

    await expect(
      client.sendNotification({
        type: 'email_verification',
        recipientEmail: 'customer@example.com',
        recipientName: 'Nguyen Van A',
        payload: { verificationUrl: 'http://localhost:5173/verify-email?token=abc' },
      }),
    ).rejects.toThrow(/timed out after 50ms/);
  });

  it('createHttpNotificationClient rejects HTTP redirects without forwarding the Ed25519 token', async () => {
    let targetHitCount = 0;
    const targetServer = http.createServer((_req, res) => {
      targetHitCount += 1;
      res.statusCode = 200;
      res.end('{}');
    });

    const redirectServer = http.createServer((_req, res) => {
      const targetAddr = targetServer.address() as AddressInfo;
      res.statusCode = 302;
      res.setHeader('Location', `http://127.0.0.1:${targetAddr.port}/steal`);
      res.end();
    });

    await Promise.all([
      new Promise<void>((resolve) => targetServer.listen(0, '127.0.0.1', () => resolve())),
      new Promise<void>((resolve) => redirectServer.listen(0, '127.0.0.1', () => resolve())),
    ]);
    servers.push(targetServer, redirectServer);

    const address = redirectServer.address() as AddressInfo;
    const client = createHttpNotificationClient(
      loadNotificationClientConfig({
        NOTIFICATION_SERVICE_URL: `http://127.0.0.1:${address.port}`,
        SERVICE_TOKEN_PRIVATE_KEY: ED_PRIVATE_PEM,
      }),
    );

    await expect(
      client.sendNotification({
        type: 'email_verification',
        recipientEmail: 'customer@example.com',
        recipientName: 'Nguyen Van A',
        payload: { verificationUrl: 'http://localhost:5173/verify-email?token=abc' },
      }),
    ).rejects.toThrow('Notification service request failed');
    expect(targetHitCount).toBe(0);
  });
});
