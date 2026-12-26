import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { parseNotificationEnv } from '../src/config.js';
import { createMailer, createMailtrapSandboxMailer } from '../src/mail.js';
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
  it('parses mailtrap_sandbox HTTPS transport without SMTP_HOST/SMTP_PORT', () => {
    const parsed = parseNotificationEnv({
      NOTIFICATION_PORT: '10002',
      EMAIL_TRANSPORT: 'mailtrap_sandbox',
      SMTP_FROM: 'sender@example.test',
      MAILTRAP_INBOX_ID: '123456',
      MAILTRAP_API_TOKEN: 'mailtrap-token-fixture',
      SERVICE_TOKEN_PUBLIC_KEY: input.SERVICE_TOKEN_PUBLIC_KEY,
    });
    expect(parsed.emailTransport).toBe('mailtrap_sandbox');
    expect(parsed.smtp).toBeUndefined();
    expect(parsed.mailtrap).toMatchObject({
      apiBaseUrl: 'https://sandbox.api.mailtrap.io',
      inboxId: '123456',
      apiToken: 'mailtrap-token-fixture',
      from: 'sender@example.test',
    });

    expect(() =>
      parseNotificationEnv({
        NOTIFICATION_PORT: '10002',
        EMAIL_TRANSPORT: 'mailtrap_sandbox',
        SMTP_FROM: 'sender@example.test',
        MAILTRAP_INBOX_ID: '123456',
        SERVICE_TOKEN_PUBLIC_KEY: input.SERVICE_TOKEN_PUBLIC_KEY,
      }),
    ).toThrow(/MAILTRAP_API_TOKEN/);

    expect(() =>
      parseNotificationEnv({
        NOTIFICATION_PORT: '10002',
        EMAIL_TRANSPORT: 'mailtrap_sandbox',
        SMTP_FROM: 'sender@example.test',
        MAILTRAP_INBOX_ID: 'abc',
        MAILTRAP_API_TOKEN: 'mailtrap-token-fixture',
        SERVICE_TOKEN_PUBLIC_KEY: input.SERVICE_TOKEN_PUBLIC_KEY,
      }),
    ).toThrow(/MAILTRAP_INBOX_ID/);

    expect(() =>
      parseNotificationEnv({
        NOTIFICATION_PORT: '10002',
        EMAIL_TRANSPORT: 'mailtrap_sandbox',
        SMTP_FROM: 'sender@example.test',
        MAILTRAP_INBOX_ID: '123456',
        MAILTRAP_API_TOKEN: 'mailtrap-token-fixture',
        MAILTRAP_API_BASE_URL: 'http://sandbox.api.mailtrap.io',
        SERVICE_TOKEN_PUBLIC_KEY: input.SERVICE_TOKEN_PUBLIC_KEY,
      }),
    ).toThrow(/MAILTRAP_API_BASE_URL/);
  });
  it('sends validated mail via Mailtrap Sandbox HTTPS API and sanitizes failures', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ success: true, message_ids: ['mt-msg-1'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const mailer = createMailtrapSandboxMailer(
      {
        apiBaseUrl: 'https://sandbox.api.mailtrap.io/',
        inboxId: '987654',
        apiToken: 'secret-mailtrap-token',
        from: 'sender@example.test',
      },
      fetchMock,
    );
    await expect(mailer.verify()).resolves.toBeUndefined();
    await expect(mailer.send(message)).resolves.toEqual({ messageId: 'mt-msg-1' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://sandbox.api.mailtrap.io/api/send/987654',
      expect.objectContaining({
        method: 'POST',
        redirect: 'error',
        headers: {
          'Api-Token': 'secret-mailtrap-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: { email: 'sender@example.test' },
          to: [{ email: 'recipient@example.test' }],
          subject: 'Test email',
          text: 'Test content',
        }),
      }),
    );

    await expect(mailer.send({ ...message, to: 'bad' })).rejects.toThrow(/^Invalid email input$/);

    const failFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('secret-mailtrap-token failed', {
        status: 500,
      }),
    );
    const failingMailer = createMailtrapSandboxMailer(
      {
        apiBaseUrl: 'https://sandbox.api.mailtrap.io',
        inboxId: '987654',
        apiToken: 'secret-mailtrap-token',
        from: 'sender@example.test',
      },
      failFetch,
    );
    await expect(failingMailer.send(message)).rejects.toThrow(/^SMTP delivery failed$/);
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
    expect(parseNotificationEnv({ ...input, NODE_ENV: 'production' }).smtp?.requireTLS).toBe(true);
    expect(
      parseNotificationEnv({ ...input, SMTP_USER: 'test', SMTP_PASSWORD: 'fixture' }).smtp
        ?.requireTLS,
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
