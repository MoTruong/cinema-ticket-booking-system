import { PaymentWebhookPayloadSchema } from '@ctbs/shared';
import { Router, type Request } from 'express';
import type { Logger } from 'pino';
import { buildGuestManageUrl } from '../lib/booking-helpers.js';
import { AppError, getRequestId } from '../lib/errors.js';
import type { NotificationClient } from '../lib/notification-client.js';
import {
  verifyPaymentWebhookSignature,
  WEBHOOK_HEADERS,
  type PaymentWebhookConfig,
} from '../lib/payment-webhook.js';
import { parseWithSchema } from '../lib/validation.js';
import type { BookingsRepository } from '../repositories/bookings.js';

export interface WebhooksRouterOptions {
  webhookConfig: PaymentWebhookConfig;
  notificationClient?: NotificationClient;
  spaBaseUrl?: string;
  logger?: Logger;
}

function getSingleHeader(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
}

/**
 * Create the /api/v1/internal/webhooks router for signed S2S webhook ingestion.
 */
export function createWebhooksRouter(
  repo: BookingsRepository,
  options: WebhooksRouterOptions,
): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.post('/payment', async (req, res) => {
    const requestId = getRequestId(req, res);
    const timestamp = getSingleHeader(req, WEBHOOK_HEADERS.timestamp);
    const eventId = getSingleHeader(req, WEBHOOK_HEADERS.eventId);
    const signature = getSingleHeader(req, WEBHOOK_HEADERS.signature);

    const verification = verifyPaymentWebhookSignature(
      {
        timestamp,
        eventId,
        rawBody: req.rawBody,
        signature,
      },
      {
        secret: options.webhookConfig.secret,
        maxAgeSeconds: options.webhookConfig.maxAgeSeconds,
      },
    );

    if (!verification.valid) {
      if (verification.code === 'EXPIRED_TIMESTAMP') {
        throw new AppError(
          401,
          'EXPIRED_WEBHOOK_TIMESTAMP',
          'Webhook timestamp is outside the allowed replay window',
        );
      }
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid payment webhook signature');
    }

    const payload = parseWithSchema(
      PaymentWebhookPayloadSchema,
      req.body,
      'Invalid payment webhook payload',
    );

    if (payload.eventId.toLowerCase() !== verification.eventId) {
      throw new AppError(
        401,
        'WEBHOOK_EVENT_ID_MISMATCH',
        'Webhook event ID header does not match payload eventId',
      );
    }

    const result = await repo.processPaymentWebhook(payload);

    if (
      result.status === 'processed' &&
      result.transition === 'confirmed' &&
      options.notificationClient &&
      result.notificationContext
    ) {
      try {
        const ctx = result.notificationContext;
        const guestManageFields = ctx.guestManageToken
          ? {
              guestManageToken: ctx.guestManageToken,
              guestManageUrl: buildGuestManageUrl(
                options.spaBaseUrl ?? 'http://localhost:5173',
                ctx.bookingCode,
                ctx.guestManageToken,
              ),
              ...(ctx.guestManageExpiresAt
                ? { guestManageExpiresAt: ctx.guestManageExpiresAt }
                : {}),
            }
          : {};

        await options.notificationClient.sendNotification(
          {
            type: 'booking_ticket',
            recipientEmail: ctx.customerEmail,
            recipientName: ctx.customerName,
            bookingCode: ctx.bookingCode,
            payload: {
              movieTitle: ctx.movieTitle,
              cinemaName: ctx.cinemaName,
              screenName: ctx.screenName,
              startsAt: ctx.startsAt,
              totalAmountVnd: ctx.totalAmountVnd,
              seats: ctx.seats,
              ticketQrCodes: ctx.seats
                .map((seat) => seat.ticketQrCode)
                .filter((qr): qr is string => qr !== null),
              ...guestManageFields,
            },
          },
          ...(requestId !== undefined ? [{ requestId }] : []),
        );
      } catch (err) {
        options.logger?.error(
          {
            err,
            bookingCode: result.booking.bookingCode,
            eventId: result.eventId,
            requestId,
          },
          'Booking confirmed via webhook, but ticket notification failed',
        );
      }
    }

    res.status(200).json({
      received: true,
      eventId: result.eventId,
      status: result.status,
    });
  });

  return router;
}
