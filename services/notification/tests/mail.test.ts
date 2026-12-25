import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { parseNotificationEnv } from '../src/config.js';
import { createMailer } from '../src/mail.js';
import { createCachedHealthCheck } from '../src/server.js';

const input = {
  NOTIFICATION_PORT: '3002',
  SMTP_HOST: 'mailpit',
  SMTP_PORT: '1025',
  SMTP_FROM: 'sender@example.test',
  SERVICE_TOKEN_PUBLIC_KEY: generateKeyPairSync('ed25519')
    .publicKey.export({ type: 'spki', format: 'pem' })
    .toString(),
};
const message = { to: 'recipient@example.test', subject: 'Test email', text: 'Test content' };

describe('SMTP configuration and helpers', () => {
  it('parses development Mailpit configuration without authentication', () => {
    expect(parseNotificationEnv(input).smtp).toMatchObject({
      port: 1025,
      secure: false,
      requireTLS: false,
      auth: undefined,
    });
  });
  it('supports PORT fallback, SMTP_TIMEOUT_MS, and SMTP_HEALTH_CACHE_MS defaults', () => {
    const withoutNotifPort = { ...input } as Record<string, string | undefined>;
    delete withoutNotifPort.NOTIFICATION_PORT;
    const devParsed = parseNotificationEnv({ ...withoutNotifPort, PORT: '10002' });
    expect(devParsed.port).toBe(10002);
    expect(devParsed.smtp.timeoutMs).toBe(5000);
    expect(devParsed.smtpHealthCacheMs).toBe(0);

    expect(parseNotificationEnv({ ...input, PORT: '10002' }).port).toBe(3002);

    const prodParsed = parseNotificationEnv({
      ...input,
      NODE_ENV: 'production',
      SMTP_TIMEOUT_MS: '10000',
    });
    expect(prodParsed.smtp.timeoutMs).toBe(10000);
    expect(prodParsed.smtpHealthCacheMs).toBe(60000);

    expect(parseNotificationEnv({ ...input, SMTP_HEALTH_CACHE_MS: '0' }).smtpHealthCacheMs).toBe(0);
    expect(() => parseNotificationEnv({ ...input, SMTP_TIMEOUT_MS: '100' })).toThrow(/Invalid/);
    expect(() => parseNotificationEnv({ ...input, SMTP_TIMEOUT_MS: '50000' })).toThrow(/Invalid/);
    expect(() => parseNotificationEnv({ ...input, SMTP_HEALTH_CACHE_MS: '-1' })).toThrow(/Invalid/);
    expect(() => parseNotificationEnv({ ...input, SMTP_HEALTH_CACHE_MS: '999999' })).toThrow(
      /Invalid/,
    );
  });
  it('caches only successful SMTP health checks for TTL', async () => {
    let currentTime = 1_000;
    const check = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('temporary error'))
      .mockResolvedValue(undefined);
    const cachedCheck = createCachedHealthCheck(check, 60_000, () => currentTime);

    await expect(cachedCheck()).rejects.toThrow('temporary error');
    expect(check).toHaveBeenCalledTimes(1);

    await expect(cachedCheck()).resolves.toBeUndefined();
    expect(check).toHaveBeenCalledTimes(2);

    currentTime += 30_000;
    await expect(cachedCheck()).resolves.toBeUndefined();
    expect(check).toHaveBeenCalledTimes(2);

    currentTime += 30_000;
    await expect(cachedCheck()).resolves.toBeUndefined();
    expect(check).toHaveBeenCalledTimes(3);

    const uncached = createCachedHealthCheck(check, 0, () => currentTime);
    await expect(uncached()).resolves.toBeUndefined();
    expect(check).toHaveBeenCalledTimes(4);
  });
  it('requires TLS for production or authentication', () => {
    expect(parseNotificationEnv({ ...input, NODE_ENV: 'production' }).smtp.requireTLS).toBe(true);
    expect(
      parseNotificationEnv({ ...input, SMTP_USER: 'test', SMTP_PASSWORD: 'fixture' }).smtp
        .requireTLS,
    ).toBe(true);
  });
  it.each([
    { SMTP_PORT: '1.5' },
    { SMTP_PORT: '65536' },
    { SMTP_HOST: ' ' },
    { SMTP_FROM: 'bad address' },
    { SMTP_SECURE: 'maybe' },
    { SMTP_USER: 'incomplete' },
    { SERVICE_TOKEN_PUBLIC_KEY: undefined },
    { SERVICE_TOKEN_PUBLIC_KEY: 'invalid' },
  ])('rejects invalid configuration %j', (overrides) => {
    expect(() => parseNotificationEnv({ ...input, ...overrides })).toThrow(/Invalid/);
  });
  it('sends validated mail from the configured address and returns only the ID', async () => {
    const transport = {
      verify: vi.fn().mockResolvedValue(true),
      sendMail: vi.fn().mockResolvedValue({ messageId: 'id', response: 'smtp details' }),
    };
    const mailer = createMailer(parseNotificationEnv(input).smtp, transport);
    await expect(mailer.verify()).resolves.toBeUndefined();
    await expect(mailer.send(message)).resolves.toEqual({ messageId: 'id' });
    expect(transport.sendMail).toHaveBeenCalledWith({ ...message, from: input.SMTP_FROM });
  });
  it.each([
    ['bad recipient', { to: 'bad address' }],
    ['additional recipient', { to: 'one@example.test, two@example.test' }],
    ['blank subject', { subject: ' ' }],
    ['header injection', { subject: 'Hello\r\nBcc: other@example.test' }],
    ['trailing newline', { subject: 'Hello\n' }],
    ['missing body', { text: undefined }],
    ['oversize body', { text: 'é'.repeat(32 * 1024 + 1) }],
    ['sender override', { from: 'other@example.test' }],
  ])('rejects %s before sending', async (_label, overrides) => {
    const transport = { verify: vi.fn(), sendMail: vi.fn() };
    const mailer = createMailer(parseNotificationEnv(input).smtp, transport);
    await expect(mailer.send({ ...message, ...overrides })).rejects.toThrow('Invalid email input');
    expect(transport.sendMail).not.toHaveBeenCalled();
  });
  it('reports sanitized verification and delivery errors', async () => {
    const transport = {
      verify: vi.fn().mockRejectedValue(new Error('credential-fixture')),
      sendMail: vi.fn().mockRejectedValue(new Error('credential-fixture')),
    };
    const mailer = createMailer(parseNotificationEnv(input).smtp, transport);
    await expect(mailer.verify()).rejects.toThrow(/^SMTP verification failed$/);
    await expect(mailer.send(message)).rejects.toThrow(/^SMTP delivery failed$/);
  });
});
