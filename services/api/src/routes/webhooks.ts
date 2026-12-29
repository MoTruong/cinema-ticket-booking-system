import { PaymentWebhookPayloadSchema } from '@ctbs/shared';
import { Router, type Request } from 'express';
import type { Logger } from 'pino';
import { buildGuestManageUrl } from '../lib/booking-helpers.js';
import { AppError, getRequestId } from '../lib/errors.js';
import type { NotificationClient } from '../lib/notification-client.js';
import type { PaymentClient } from '../lib/payment-client.js';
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
  paymentClient?: PaymentClient;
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

    if (result.status === 'processed' && result.latePaymentReconciliation) {
      const recon = result.latePaymentReconciliation;
      options.logger?.error(
        {
          requestId,
          bookingId: recon.bookingId,
          bookingCode: recon.bookingCode,
          bookingStatus: recon.bookingStatus,
          paymentId: recon.paymentTransactionId,
          eventId: recon.eventId,
          amountVnd: recon.amountVnd,
          requiresReconciliation: true,
        },
        'Late payment.succeeded webhook received for non-pending booking; reconciliation required',
      );

      if (
        options.paymentClient?.refundSession &&
        (recon.bookingStatus === 'expired' || recon.bookingStatus === 'cancelled')
      ) {
        const idempotencyKey = `late-payment-refund-${recon.paymentTransactionId}`;
        try {
          await options.paymentClient.refundSession({
            paymentId: recon.paymentTransactionId,
            idempotencyKey,
            reason: `Auto-refund: late payment after booking ${recon.bookingStatus}`,
            ...(requestId !== undefined ? { requestId } : {}),
          });
        } catch (err) {
          options.logger?.error(
            {
              err,
              requestId,
              bookingId: recon.bookingId,
              bookingCode: recon.bookingCode,
              paymentId: recon.paymentTransactionId,
              idempotencyKey,
              eventId: recon.eventId,
              requiresReconciliation: true,
            },
            'Auto-refund failed for late payment.succeeded webhook; reconciliation required',
          );
        }
      }
    }

    if (result.status === 'processed' && result.checkedInRefundConflict) {
      const conflict = result.checkedInRefundConflict;
      options.logger?.error(
        {
          requestId,
          bookingId: conflict.bookingId,
          bookingCode: conflict.bookingCode,
          bookingStatus: conflict.bookingStatus,
          paymentId: conflict.paymentTransactionId,
          eventId: conflict.eventId,
          amountVnd: conflict.amountVnd,
          requiresReconciliation: true,
        },
        'Blocked payment.refunded webhook for booking with checked-in ticket(s); reconciliation required',
      );
    }

    if (
      result.status === 'processed' &&
      result.transition === 'confirmed' &&
      options.notificationClient &&
      result.notificationContext
    ) {
      const ctx = result.notificationContext;
      const guestManageFields = ctx.guestManageToken
        ? {
            guestManageToken: ctx.guestManageToken,
            guestManageUrl: buildGuestManageUrl(
              options.spaBaseUrl ?? 'http://localhost:5173',
              ctx.bookingCode,
              ctx.guestManageToken,
            ),
            ...(ctx.guestManageExpiresAt ? { guestManageExpiresAt: ctx.guestManageExpiresAt } : {}),
          }
        : {};

      const ticketPayload = {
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
      };

      try {
        await options.notificationClient.sendNotification(
          {
            type: 'booking_ticket',
            recipientEmail: ctx.customerEmail,
            recipientName: ctx.customerName,
            bookingCode: ctx.bookingCode,
            payload: ticketPayload,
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

        if (repo.enqueueTicketNotificationRetry) {
          try {
            await repo.enqueueTicketNotificationRetry({
              bookingId: result.booking.id,
              eventId: result.eventId,
              bookingCode: ctx.bookingCode,
              recipientEmail: ctx.customerEmail,
              recipientName: ctx.customerName,
              payload: ticketPayload,
              lastError: err instanceof Error ? err.message : String(err),
            });
          } catch (enqueueErr) {
            options.logger?.error(
              {
                err: enqueueErr,
                bookingId: result.booking.id,
                bookingCode: result.booking.bookingCode,
                eventId: result.eventId,
                requestId,
              },
              'Failed to enqueue ticket notification retry in outbox',
            );
          }
        }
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
