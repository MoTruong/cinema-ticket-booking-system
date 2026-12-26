import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import type { parseNotificationEnv } from './config.js';

const maxBodyBytes = 64 * 1024;
const body = z
  .string()
  .min(1)
  .refine((value) => Buffer.byteLength(value) <= maxBodyBytes);
const sendMailInput = z
  .object({
    to: z.email().max(255),
    subject: z
      .string()
      .regex(/^[^\p{Cc}]+$/u)
      .trim()
      .min(1)
      .max(200),
    text: body.optional(),
    html: body.optional(),
  })
  .strict()
  .refine(({ text, html }) => text !== undefined || html !== undefined);

export type SendMailInput = z.input<typeof sendMailInput>;
type SmtpConfig = Omit<
  NonNullable<ReturnType<typeof parseNotificationEnv>['smtp']>,
  'timeoutMs'
> & {
  timeoutMs?: number;
};
export interface MailtrapSandboxConfig {
  apiBaseUrl: string;
  inboxId: string;
  apiToken: string;
  from: string;
  timeoutMs?: number;
}
type MailTransport = Pick<ReturnType<typeof nodemailer.createTransport>, 'verify' | 'sendMail'>;

export function createMailer(
  { from, host, port, secure, requireTLS, auth, timeoutMs = 5_000 }: SmtpConfig,
  transport: MailTransport = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure && requireTLS,
    ...(auth ? { auth } : {}),
    dnsTimeout: timeoutMs,
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: Math.max(timeoutMs * 2, 4_000),
    disableFileAccess: true,
    disableUrlAccess: true,
  }),
) {
  return {
    async verify(): Promise<void> {
      try {
        if (!(await transport.verify())) throw new Error('SMTP unavailable');
      } catch {
        throw new Error('SMTP verification failed');
      }
    },
    async send(input: SendMailInput): Promise<{ messageId: string }> {
      const result = sendMailInput.safeParse(input);
      if (!result.success) throw new Error('Invalid email input');
      try {
        const { messageId } = await transport.sendMail({ from, ...result.data });
        return { messageId };
      } catch {
        throw new Error('SMTP delivery failed');
      }
    },
  };
}

/**
 * Create an HTTPS mailer targeting Mailtrap Email Testing Sandbox API (port 443).
 * Used on platforms like Render Free Tier where outbound SMTP ports 25/465/587 are blocked.
 */
export function createMailtrapSandboxMailer(
  config: MailtrapSandboxConfig,
  fetchImpl: typeof fetch = fetch,
) {
  const endpointUrl = `${config.apiBaseUrl.replace(/\/+$/, '')}/api/send/${config.inboxId}`;
  const timeoutMs = config.timeoutMs ?? 10_000;

  return {
    async verify(): Promise<void> {
      // Config is already validated fail-fast at startup; avoid burning API quota on /health probes.
    },
    async send(input: SendMailInput): Promise<{ messageId: string }> {
      const result = sendMailInput.safeParse(input);
      if (!result.success) throw new Error('Invalid email input');

      try {
        const response = await fetchImpl(endpointUrl, {
          method: 'POST',
          headers: {
            'Api-Token': config.apiToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: { email: config.from },
            to: [{ email: result.data.to }],
            subject: result.data.subject,
            ...(result.data.text !== undefined ? { text: result.data.text } : {}),
            ...(result.data.html !== undefined ? { html: result.data.html } : {}),
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (!response.ok) {
          await response.body?.cancel().catch(() => undefined);
          throw new Error('SMTP delivery failed');
        }

        const payload = (await response.json().catch(() => ({}))) as { message_ids?: unknown };
        const firstId = Array.isArray(payload.message_ids)
          ? payload.message_ids.find((id): id is string => typeof id === 'string' && id.length > 0)
          : undefined;
        return { messageId: firstId ?? randomUUID() };
      } catch {
        throw new Error('SMTP delivery failed');
      }
    },
  };
}
