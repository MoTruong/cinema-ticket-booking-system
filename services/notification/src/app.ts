import { randomUUID } from 'node:crypto';
import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { NotificationLogStore } from './log-store.js';
import { createHttpLogger, createLogger, NOTIFICATION_SERVICE_NAME } from './logger.js';
import type { SendMailInput } from './mail.js';
import { requireServiceToken, type createServiceTokenVerifier } from './service-auth.js';
import {
  NotificationTemplateError,
  renderNotificationEmail,
  sendNotificationBodySchema,
} from './templates.js';

export const NOTIFICATION_SEND_SCOPE = 'notification:send';

export interface NotificationHealthDependencies {
  database: { raw(query: string): PromiseLike<unknown> };
  checkSmtp(): Promise<void>;
  logger?: Logger;
  sendMail?: (input: SendMailInput) => Promise<{ messageId: string }>;
  verifyServiceToken?: ReturnType<typeof createServiceTokenVerifier>;
  logStore?: NotificationLogStore;
}

export function createApp({
  database,
  checkSmtp,
  logger = createLogger(),
  sendMail,
  verifyServiceToken,
  logStore,
}: NotificationHealthDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(createHttpLogger(logger), helmet());
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', async (_request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    try {
      await Promise.all([database.raw('select 1'), checkSmtp()]);
      response.status(200).json({ status: 'ok', service: NOTIFICATION_SERVICE_NAME });
    } catch {
      response.status(503).json({ status: 'unavailable', service: NOTIFICATION_SERVICE_NAME });
    }
  });

  if (sendMail && verifyServiceToken) {
    app.post(
      '/api/v1/notifications/send',
      requireServiceToken(verifyServiceToken, NOTIFICATION_SEND_SCOPE),
      async (req, res, next) => {
        try {
          const parsed = sendNotificationBodySchema.safeParse(req.body);
          if (!parsed.success) {
            res.status(400).json({
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Invalid notification request payload',
              },
            });
            return;
          }

          const input = parsed.data;
          let rendered;
          try {
            rendered = await renderNotificationEmail(input);
          } catch (templateErr) {
            if (templateErr instanceof NotificationTemplateError) {
              res.status(templateErr.statusCode).json({
                error: {
                  code: templateErr.code,
                  message: templateErr.message,
                },
              });
              return;
            }
            throw templateErr;
          }
          const requestId = typeof req.id === 'string' ? req.id : undefined;

          const notificationId = logStore
            ? (
                await logStore.createPending({
                  requestId,
                  notificationType: input.type,
                  recipientEmail: input.recipientEmail,
                  subject: rendered.subject,
                })
              ).id
            : randomUUID();

          try {
            const { messageId } = await sendMail({
              to: input.recipientEmail,
              subject: rendered.subject,
              text: rendered.text,
              html: rendered.html,
            });
            if (logStore) {
              await logStore.markSent(notificationId, messageId);
            }
            res.status(200).json({ notificationId, status: 'sent' });
          } catch (mailErr) {
            const safeReason = mailErr instanceof Error ? mailErr.message : 'SMTP delivery failed';
            if (logStore) {
              await logStore.markFailed(notificationId, safeReason).catch(() => undefined);
            }
            logger.error(
              { requestId, notificationId, type: input.type },
              'Notification email delivery failed',
            );
            res.status(502).json({
              error: {
                code: 'NOTIFICATION_DELIVERY_FAILED',
                message: 'Failed to deliver notification',
              },
            });
          }
        } catch (err) {
          next(err);
        }
      },
    );
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Resource not found' } });
  });

  const onError: ErrorRequestHandler = (error: unknown, req, res, next) => {
    if (res.headersSent) return next(new Error('Notification request failed'));
    if (typeof error === 'object' && error !== null) {
      const errType = 'type' in error ? error.type : undefined;
      const errStatus = 'status' in error ? error.status : undefined;
      if (errType === 'entity.too.large' || errStatus === 413) {
        res.status(413).json({
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Request body exceeds maximum allowed size',
          },
        });
        return;
      }
      if (errType === 'entity.parse.failed' || errStatus === 400) {
        res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'Malformed request body' },
        });
        return;
      }
    }
    logger.error({ requestId: req.id }, 'Notification request failed');
    res.status(500).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' },
    });
  };
  app.use(onError);
  return app;
}
