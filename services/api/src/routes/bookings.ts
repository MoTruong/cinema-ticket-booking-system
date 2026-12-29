import {
  BookingCodeSchema,
  BookingListQuerySchema,
  CancelBookingRequestSchema,
  CreateBookingRequestSchema,
  PublicBookingLookupRequestSchema,
  z,
} from '@ctbs/shared';
import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import { AuthError, type AuthConfig } from '../auth/index.js';
import type { BookingPolicyConfig } from '../config/env.js';
import { AppError, getRequestId } from '../lib/errors.js';
import type { NotificationClient } from '../lib/notification-client.js';
import type { PaymentClient } from '../lib/payment-client.js';
import { createRouteRateLimiter } from '../lib/security.js';
import { parseWithSchema } from '../lib/validation.js';
import {
  createAuthenticateMiddleware,
  createRequireAuthMiddleware,
} from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import type { BookingsRepository } from '../repositories/bookings.js';

export interface BookingsRouterOptions {
  authConfig?: AuthConfig;
  paymentClient?: PaymentClient;
  notificationClient?: NotificationClient;
  bookingPolicy?: Partial<BookingPolicyConfig>;
  logger?: Logger;
}

const BookingCodeParamsSchema = z.object({
  bookingCode: BookingCodeSchema,
});

/**
 * Create the /api/v1/bookings router for customer/guest booking creation,
 * scoped booking reads, masked guest ticket lookup, and policy-enforced cancellation.
 */
export function createBookingsRouter(
  repo: BookingsRepository,
  options: BookingsRouterOptions = {},
): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const requireAuth = createRequireAuthMiddleware(options.authConfig);
  const optionalAuth: RequestHandler = options.authConfig
    ? createAuthenticateMiddleware(options.authConfig, { optional: true })
    : (_req, _res, next) => next();

  const createBookingLimiter = createRouteRateLimiter({
    windowMs: options.bookingPolicy?.createRateLimitWindowMs ?? 60_000,
    max: options.bookingPolicy?.createRateLimitMax ?? 15,
    message: 'Too many booking creation attempts, please try again shortly',
  });

  const lookupBookingLimiter = createRouteRateLimiter({
    windowMs: options.bookingPolicy?.lookupRateLimitWindowMs ?? 60_000,
    max: options.bookingPolicy?.lookupRateLimitMax ?? 20,
    message: 'Too many ticket lookup attempts, please try again shortly',
  });

  const cancelBookingLimiter = createRouteRateLimiter({
    windowMs: options.bookingPolicy?.lookupRateLimitWindowMs ?? 60_000,
    max: options.bookingPolicy?.lookupRateLimitMax ?? 20,
    message: 'Too many booking cancellation attempts, please try again shortly',
  });

  router.post('/', createBookingLimiter, optionalAuth, async (req, res) => {
    const payload = parseWithSchema(
      CreateBookingRequestSchema,
      req.body,
      'Invalid booking payload',
    );
    const requestId = getRequestId(req, res);

    if (!options.paymentClient) {
      throw new AppError(
        503,
        'PAYMENT_SERVICE_UNAVAILABLE',
        'Payment service client is not configured',
      );
    }

    const pendingResult = await repo.createPendingBooking({
      showtimeId: payload.showtimeId,
      holdToken: payload.holdToken,
      ...(req.auth?.userId !== undefined ? { userId: req.auth.userId } : {}),
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      customerPhone: payload.customerPhone,
      concessions: payload.concessions,
    });

    let paymentSession;
    try {
      paymentSession = await options.paymentClient.createSession({
        bookingId: pendingResult.booking.id,
        bookingCode: pendingResult.booking.bookingCode,
        amountVnd: pendingResult.booking.totalAmountVnd,
        idempotencyKey: `booking-${pendingResult.booking.id}`,
        paymentProvider: payload.paymentProvider,
        ...(pendingResult.booking.paymentExpiresAt
          ? { expiresAt: pendingResult.booking.paymentExpiresAt }
          : {}),
        ...(requestId !== undefined ? { requestId } : {}),
      });
    } catch (err) {
      try {
        await repo.markBookingPaymentInitFailed(
          pendingResult.booking.id,
          'Payment session initialization failed',
        );
      } catch (cleanupErr) {
        options.logger?.error(
          { err: cleanupErr, bookingId: pendingResult.booking.id, requestId },
          'Failed to clean up pending booking after payment initiation failure',
        );
      }
      throw err;
    }

    const updatedBooking = await repo.attachPaymentSession(
      pendingResult.booking.id,
      paymentSession.paymentId,
      paymentSession.expiresAt,
    );

    res.status(201).json({
      booking: updatedBooking,
      paymentUrl: paymentSession.paymentUrl,
      paymentCheckoutToken: paymentSession.checkoutToken,
      guestManageToken: pendingResult.guestManageToken,
    });
  });

  router.get(
    '/',
    requireAuth,
    authorize('customer', 'staff', 'manager', 'admin'),
    async (req, res) => {
      const query = parseWithSchema(
        BookingListQuerySchema,
        req.query,
        'Invalid booking list query',
      );
      const principal = req.auth!;

      let scopedCinemaId: string | null = null;
      if (principal.role === 'manager') {
        if (!principal.cinemaId) {
          throw new AuthError(
            403,
            'AUTH_CINEMA_SCOPE_REQUIRED',
            'Assigned cinema scope is required',
          );
        }
        if (query.cinemaId && query.cinemaId !== principal.cinemaId) {
          throw new AuthError(
            403,
            'AUTH_CINEMA_SCOPE_FORBIDDEN',
            'Access denied for the requested cinema',
          );
        }
        scopedCinemaId = principal.cinemaId;
      }

      const result = await repo.listBookings({
        actorRole: principal.role,
        actorUserId: principal.userId,
        scopedCinemaId,
        query,
      });

      res.status(200).json(result);
    },
  );

  router.post('/lookup', lookupBookingLimiter, async (req, res) => {
    const payload = parseWithSchema(
      PublicBookingLookupRequestSchema,
      req.body,
      'Invalid booking lookup request',
    );

    const summary = await repo.lookupPublicBooking(payload.bookingCode, payload.guestManageToken);
    if (!summary) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
    }

    res.status(200).json(summary);
  });

  router.get(
    '/:bookingCode',
    requireAuth,
    authorize('customer', 'staff', 'manager', 'admin'),
    async (req, res) => {
      const { bookingCode } = parseWithSchema(
        BookingCodeParamsSchema,
        req.params,
        'Invalid bookingCode',
      );
      const principal = req.auth!;

      const booking = await repo.getBookingByCode(bookingCode, {
        role: principal.role,
        userId: principal.userId,
        cinemaId: principal.cinemaId,
      });

      if (!booking) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
      }

      res.status(200).json(booking);
    },
  );

  router.post('/:bookingCode/cancel', cancelBookingLimiter, optionalAuth, async (req, res) => {
    const { bookingCode } = parseWithSchema(
      BookingCodeParamsSchema,
      req.params,
      'Invalid bookingCode',
    );
    const payload = parseWithSchema(
      CancelBookingRequestSchema,
      req.body ?? {},
      'Invalid cancellation request',
    );
    const requestId = getRequestId(req, res);

    const result = await repo.cancelBooking({
      bookingCode,
      ...(req.auth
        ? {
            actor: {
              role: req.auth.role,
              userId: req.auth.userId,
              cinemaId: req.auth.cinemaId,
            },
          }
        : {}),
      ...(payload.guestManageToken !== undefined
        ? { guestManageToken: payload.guestManageToken }
        : {}),
      ...(payload.reason !== undefined ? { reason: payload.reason } : {}),
    });

    if (result.previousStatus === 'confirmed' && result.booking.paymentTransactionId) {
      if (options.paymentClient?.refundSession) {
        const idempotencyKey = `refund-booking-${result.booking.id}`;
        try {
          await options.paymentClient.refundSession({
            paymentId: result.booking.paymentTransactionId,
            idempotencyKey,
            ...(result.booking.cancellationReason
              ? { reason: result.booking.cancellationReason }
              : {}),
            ...(requestId !== undefined ? { requestId } : {}),
          });
        } catch (err) {
          options.logger?.error(
            {
              err,
              bookingId: result.booking.id,
              bookingCode: result.booking.bookingCode,
              paymentId: result.booking.paymentTransactionId,
              idempotencyKey,
              requestId,
              requiresRefundReconciliation: true,
            },
            'Booking cancelled, but payment refund request failed; reconciliation required',
          );
        }
      } else {
        options.logger?.warn(
          {
            bookingId: result.booking.id,
            bookingCode: result.booking.bookingCode,
            paymentId: result.booking.paymentTransactionId,
            requestId,
          },
          'Confirmed booking cancelled without payment refund client configured',
        );
      }
    }

    if (options.notificationClient) {
      try {
        const ctx = result.notificationContext;
        await options.notificationClient.sendNotification(
          {
            type: 'booking_cancelled',
            recipientEmail: ctx.customerEmail,
            recipientName: ctx.customerName,
            bookingCode: ctx.bookingCode,
            payload: {
              movieTitle: ctx.movieTitle,
              cinemaName: ctx.cinemaName,
              screenName: ctx.screenName,
              startsAt: ctx.startsAt,
              totalAmountVnd: ctx.totalAmountVnd,
              cancellationReason: ctx.cancellationReason,
              seats: ctx.seats.map((seat) => seat.seatCode),
            },
          },
          ...(requestId !== undefined ? [{ requestId }] : []),
        );
      } catch (err) {
        options.logger?.warn(
          { err, bookingCode: result.booking.bookingCode, requestId },
          'Failed to dispatch booking cancellation notification',
        );
      }
    }

    res.status(200).json(result.booking);
  });

  return router;
}
