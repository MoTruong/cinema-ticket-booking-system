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
type SmtpConfig = Omit<ReturnType<typeof parseNotificationEnv>['smtp'], 'timeoutMs'> & {
  timeoutMs?: number;
};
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
