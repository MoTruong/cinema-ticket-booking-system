import type {
  Booking,
  BookingConcession,
  BookingConcessionInput,
  BookingListQuery,
  BookingSeat,
  BookingShowtimeSummary,
  BookingStatus,
  CheckInTicketResponse,
  PaginatedBookingsResponse,
  PaymentWebhookPayload,
  PublicBookingLookupResponse,
  ScreenFormat,
  SeatType,
  ShowtimeStatus,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import type { AuthenticatedRole } from '../auth/types.js';
import {
  DEFAULT_BOOKING_EXPIRATION_SWEEP_INTERVAL_MS,
  type BookingPolicyConfig,
} from '../config/env.js';
import {
  DEFAULT_CANCEL_MIN_HOURS_BEFORE_SHOWTIME,
  DEFAULT_CHECK_IN_OPEN_MINUTES_BEFORE_SHOWTIME,
  DEFAULT_GUEST_MANAGE_GRACE_HOURS_AFTER_SHOWTIME,
  evaluateBookingCancellationPolicy,
  evaluateTicketCheckInPolicy,
  generateBookingCode,
  generateGuestManageToken,
  generateTicketQrCode,
  issueSignedGuestManageToken,
  maskCustomerEmail,
  maskCustomerName,
  maskCustomerPhone,
  verifyGuestAccessToken,
} from '../lib/booking-helpers.js';
import { AppError } from '../lib/errors.js';
import { resolveShowtimeSeatPricesVnd } from '../lib/pricing-resolver.js';
import { buildPaginationMeta, toIsoDateTime, toNullableIsoDateTime } from '../lib/sql.js';
import { getVnDateParts } from '../lib/time-slot.js';
import { expireOverduePendingBookings } from './booking-expiration.js';
import { loadActivePricingContext } from './pricing-context.js';
import { DEFAULT_SEAT_HOLD_POLICY } from './seat-holds-showtimes.js';

export const DEFAULT_TICKET_NOTIFICATION_MAX_ATTEMPTS = 5;
export const DEFAULT_TICKET_NOTIFICATION_RETRY_BASE_DELAY_MS = 30_000;
export const DEFAULT_TICKET_NOTIFICATION_RETRY_MAX_DELAY_MS = 300_000;
export const DEFAULT_TICKET_NOTIFICATION_RETRY_BATCH_SIZE = 10;

export const DEFAULT_BOOKING_POLICY: BookingPolicyConfig = {
  cancelMinHoursBeforeShowtime: DEFAULT_CANCEL_MIN_HOURS_BEFORE_SHOWTIME,
  createRateLimitWindowMs: 60_000,
  createRateLimitMax: 15,
  lookupRateLimitWindowMs: 60_000,
  lookupRateLimitMax: 20,
  checkInOpenMinutesBeforeShowtime: DEFAULT_CHECK_IN_OPEN_MINUTES_BEFORE_SHOWTIME,
  checkInRateLimitWindowMs: 60_000,
  checkInRateLimitMax: 60,
  guestManageGraceHoursAfterShowtime: DEFAULT_GUEST_MANAGE_GRACE_HOURS_AFTER_SHOWTIME,
  expirationSweepIntervalMs: DEFAULT_BOOKING_EXPIRATION_SWEEP_INTERVAL_MS,
};

const MAX_BOOKING_CODE_ATTEMPTS = 5;
const MAX_TICKET_QR_ATTEMPTS = 3;

export interface CreatePendingBookingInput {
  showtimeId: string;
  holdToken: string;
  userId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  concessions: readonly BookingConcessionInput[];
}

export interface CreatePendingBookingResult {
  booking: Booking;
  guestManageToken: string | null;
}

export interface ListBookingsInput {
  actorRole: AuthenticatedRole;
  actorUserId: string;
  scopedCinemaId: string | null;
  query: BookingListQuery;
}

export interface BookingAccessContext {
  role: AuthenticatedRole;
  userId: string;
  cinemaId: string | null;
}

export interface CancelBookingInput {
  bookingCode: string;
  actor?: BookingAccessContext;
  guestManageToken?: string;
  reason?: string;
}

export interface CheckInTicketInput {
  showtimeId: string;
  ticketQrCode: string;
  actorUserId: string;
  actorRole: 'staff' | 'manager' | 'admin';
  scopedCinemaId: string | null;
}

export interface BookingNotificationContext {
  bookingCode: string;
  customerName: string;
  customerEmail: string;
  movieTitle: string;
  cinemaName: string;
  screenName: string;
  startsAt: string;
  totalAmountVnd: number;
  seats: Array<{
    seatCode: string;
    seatType: SeatType;
    unitPriceVnd: number;
    ticketQrCode: string | null;
  }>;
  cancellationReason: string | null;
  guestManageToken?: string | null;
  guestManageExpiresAt?: string | null;
}

export interface KnexBookingsRepositoryOptions {
  guestManageSigningKey?: Uint8Array;
}

export interface CancelBookingResult {
  booking: Booking;
  previousStatus: BookingStatus;
  notificationContext: BookingNotificationContext;
}

export interface LatePaymentReconciliationContext {
  bookingId: string;
  bookingCode: string;
  bookingStatus: BookingStatus;
  paymentTransactionId: string;
  eventId: string;
  amountVnd: number;
}

export interface EnqueueTicketNotificationRetryInput {
  bookingId: string;
  eventId: string;
  bookingCode: string;
  recipientEmail: string;
  recipientName: string;
  payload: Record<string, unknown>;
  lastError: string;
}

export interface TicketNotificationRetrySummary {
  claimed: number;
  sent: number;
  failed: number;
}

export interface RetryDueTicketNotificationsOptions {
  sendNotification: (
    payload: {
      type: 'booking_ticket';
      recipientEmail: string;
      recipientName: string;
      bookingCode: string;
      payload: Record<string, unknown>;
    },
    options?: { requestId?: string },
  ) => Promise<unknown>;
  now?: Date;
  batchSize?: number;
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldStop?: () => boolean;
}

export type ProcessPaymentWebhookResult =
  | {
      status: 'duplicate';
      eventId: string;
    }
  | {
      status: 'processed';
      eventId: string;
      transition: 'confirmed' | 'failed' | 'cancelled' | 'refunded' | 'noop';
      booking: Booking;
      notificationContext?: BookingNotificationContext;
      latePaymentReconciliation?: LatePaymentReconciliationContext;
      checkedInRefundConflict?: LatePaymentReconciliationContext;
    };

export interface BookingsRepository {
  createPendingBooking(input: CreatePendingBookingInput): Promise<CreatePendingBookingResult>;
  attachPaymentSession(
    bookingId: string,
    paymentTransactionId: string,
    paymentExpiresAt: string,
  ): Promise<Booking>;
  markBookingPaymentInitFailed(bookingId: string, reason: string): Promise<void>;
  listBookings(input: ListBookingsInput): Promise<PaginatedBookingsResponse>;
  getBookingByCode(bookingCode: string, access: BookingAccessContext): Promise<Booking | null>;
  lookupPublicBooking(
    bookingCode: string,
    guestManageToken?: string,
  ): Promise<PublicBookingLookupResponse | null>;
  cancelBooking(input: CancelBookingInput): Promise<CancelBookingResult>;
  getShowtimeCinemaId(showtimeId: string): Promise<string | null>;
  checkInTicket(input: CheckInTicketInput): Promise<CheckInTicketResponse>;
  processPaymentWebhook(payload: PaymentWebhookPayload): Promise<ProcessPaymentWebhookResult>;
  enqueueTicketNotificationRetry?(input: EnqueueTicketNotificationRetryInput): Promise<void>;
}

interface BookingRow {
  id: string;
  booking_code: string;
  showtime_id: string;
  cinema_id: string;
  user_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  guest_manage_token_hash: string | null;
  status: BookingStatus;
  seats_total_vnd: number;
  concessions_total_vnd: number;
  total_amount_vnd: number;
  payment_transaction_id: string | null;
  payment_expires_at: Date | string | null;
  confirmed_at: Date | string | null;
  cancelled_at: Date | string | null;
  cancellation_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface BookingSeatRow {
  id: string;
  booking_id: string;
  showtime_id: string;
  seat_id: string;
  seat_code_snapshot: string;
  seat_type_snapshot: SeatType;
  unit_price_vnd: number;
  status: BookingStatus;
  ticket_qr_code: string | null;
  checked_in_at: Date | string | null;
  checked_in_by: string | null;
  created_at: Date | string;
}

interface BookingConcessionRow {
  id: string;
  booking_id: string;
  concession_item_id: string;
  item_name_snapshot: string;
  quantity: number;
  unit_price_vnd: number;
  line_total_vnd: number;
}

interface ShowtimeForBookingRow {
  id: string;
  cinema_id: string;
  format: ScreenFormat;
  starts_at: Date | string;
  status: ShowtimeStatus;
}

interface HeldSeatRow {
  seat_id: string;
  seat_code: string;
  seat_type: SeatType;
  user_id: string | null;
  expires_at: Date | string;
}

interface ConcessionItemRow {
  id: string;
  name: string;
  price_vnd: number;
}

interface ShowtimeMetadataRow {
  id: string;
  movie_id: string;
  cinema_id: string;
  screen_id: string;
  format: ScreenFormat;
  starts_at: Date | string;
  ends_at: Date | string;
  status: ShowtimeStatus;
  movie_title: string;
  cinema_name: string;
  screen_name: string;
}

function mapShowtimeSummary(row: ShowtimeMetadataRow): BookingShowtimeSummary {
  return {
    id: row.id,
    movieId: row.movie_id,
    movieTitle: row.movie_title,
    cinemaId: row.cinema_id,
    cinemaName: row.cinema_name,
    screenId: row.screen_id,
    screenName: row.screen_name,
    format: row.format,
    startsAt: toIsoDateTime(row.starts_at),
    endsAt: toIsoDateTime(row.ends_at),
  };
}

function getPgErrorInfo(err: unknown): { code?: string; constraint?: string } {
  if (typeof err !== 'object' || err === null) {
    return {};
  }
  const record = err as { code?: unknown; constraint?: unknown; cause?: unknown };
  const cause =
    typeof record.cause === 'object' && record.cause !== null
      ? (record.cause as { code?: unknown; constraint?: unknown })
      : undefined;

  const code =
    typeof record.code === 'string'
      ? record.code
      : typeof cause?.code === 'string'
        ? cause.code
        : undefined;
  const constraint =
    typeof record.constraint === 'string'
      ? record.constraint
      : typeof cause?.constraint === 'string'
        ? cause.constraint
        : undefined;

  return {
    ...(code !== undefined ? { code } : {}),
    ...(constraint !== undefined ? { constraint } : {}),
  };
}

function isPendingBookingOverdue(
  row: Pick<BookingRow, 'status' | 'payment_expires_at'>,
  currentNow: Date,
): boolean {
  if (row.status !== 'pending_payment' || row.payment_expires_at === null) {
    return false;
  }
  const expiresAtMs = new Date(row.payment_expires_at).getTime();
  return Number.isFinite(expiresAtMs) && expiresAtMs <= currentNow.getTime();
}

function mapBookingSeatRow(row: BookingSeatRow, bookingStatus: BookingStatus): BookingSeat {
  return {
    id: row.id,
    seatId: row.seat_id,
    seatCode: row.seat_code_snapshot,
    seatType: row.seat_type_snapshot,
    unitPriceVnd: Number(row.unit_price_vnd),
    status: row.status,
    ticketQrCode:
      bookingStatus === 'confirmed' && row.status === 'confirmed' ? row.ticket_qr_code : null,
    checkedInAt: toNullableIsoDateTime(row.checked_in_at),
  };
}

function mapBookingConcessionRow(row: BookingConcessionRow): BookingConcession {
  return {
    id: row.id,
    concessionItemId: row.concession_item_id,
    itemName: row.item_name_snapshot,
    quantity: Number(row.quantity),
    unitPriceVnd: Number(row.unit_price_vnd),
    lineTotalVnd: Number(row.line_total_vnd),
  };
}

function mapBookingRow(
  row: BookingRow,
  seats: BookingSeat[],
  concessions: BookingConcession[],
  showtimeMeta: ShowtimeMetadataRow,
): Booking {
  return {
    id: row.id,
    bookingCode: row.booking_code,
    showtimeId: row.showtime_id,
    cinemaId: row.cinema_id,
    showtime: mapShowtimeSummary(showtimeMeta),
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    status: row.status,
    seatsTotalVnd: Number(row.seats_total_vnd),
    concessionsTotalVnd: Number(row.concessions_total_vnd),
    totalAmountVnd: Number(row.total_amount_vnd),
    paymentTransactionId: row.payment_transaction_id,
    paymentExpiresAt: toNullableIsoDateTime(row.payment_expires_at),
    confirmedAt: toNullableIsoDateTime(row.confirmed_at),
    cancelledAt: toNullableIsoDateTime(row.cancelled_at),
    cancellationReason: row.cancellation_reason,
    seats: seats.map((seat) => ({
      ...seat,
      ticketQrCode:
        row.status === 'confirmed' && seat.status === 'confirmed' ? seat.ticketQrCode : null,
    })),
    concessions,
    createdAt: toIsoDateTime(row.created_at),
    updatedAt: toIsoDateTime(row.updated_at),
  };
}

async function loadBookingChildrenBatched(
  db: Knex | Knex.Transaction,
  bookingIds: readonly string[],
  bookingStatusById?: ReadonlyMap<string, BookingStatus>,
): Promise<{
  seatsByBookingId: Map<string, BookingSeat[]>;
  concessionsByBookingId: Map<string, BookingConcession[]>;
}> {
  const seatsByBookingId = new Map<string, BookingSeat[]>();
  const concessionsByBookingId = new Map<string, BookingConcession[]>();

  if (bookingIds.length === 0) {
    return { seatsByBookingId, concessionsByBookingId };
  }

  const [seatRows, concessionRows] = await Promise.all([
    db<BookingSeatRow>('booking_seats')
      .select('*')
      .whereIn('booking_id', [...bookingIds])
      .orderBy('seat_code_snapshot', 'asc'),
    db<BookingConcessionRow>('booking_concessions')
      .select('*')
      .whereIn('booking_id', [...bookingIds])
      .orderBy('id', 'asc'),
  ]);

  for (const row of seatRows) {
    const list = seatsByBookingId.get(row.booking_id) ?? [];
    const bookingStatus = bookingStatusById?.get(row.booking_id) ?? row.status;
    list.push(mapBookingSeatRow(row, bookingStatus));
    seatsByBookingId.set(row.booking_id, list);
  }

  for (const row of concessionRows) {
    const list = concessionsByBookingId.get(row.booking_id) ?? [];
    list.push(mapBookingConcessionRow(row));
    concessionsByBookingId.set(row.booking_id, list);
  }

  return { seatsByBookingId, concessionsByBookingId };
}

async function loadShowtimeMetadataBatched(
  db: Knex | Knex.Transaction,
  showtimeIds: readonly string[],
): Promise<Map<string, ShowtimeMetadataRow>> {
  const uniqueIds = Array.from(new Set(showtimeIds));
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const rows = await db('showtimes as st')
    .join('movies as m', 'm.id', 'st.movie_id')
    .join('cinemas as c', 'c.id', 'st.cinema_id')
    .join('screens as sc', 'sc.id', 'st.screen_id')
    .select<ShowtimeMetadataRow[]>(
      'st.id',
      'st.movie_id',
      'st.cinema_id',
      'st.screen_id',
      'st.format',
      'st.starts_at',
      'st.ends_at',
      'st.status',
      'm.title as movie_title',
      'c.name as cinema_name',
      'sc.name as screen_name',
    )
    .whereIn('st.id', uniqueIds);

  return new Map(rows.map((row) => [row.id, row]));
}

async function loadShowtimeMetadata(
  db: Knex | Knex.Transaction,
  showtimeId: string,
): Promise<ShowtimeMetadataRow | undefined> {
  const byId = await loadShowtimeMetadataBatched(db, [showtimeId]);
  return byId.get(showtimeId);
}

async function assembleSingleBooking(
  db: Knex | Knex.Transaction,
  row: BookingRow,
  preloadedShowtimeMeta?: ShowtimeMetadataRow,
): Promise<Booking> {
  const [{ seatsByBookingId, concessionsByBookingId }, showtimeMeta] = await Promise.all([
    loadBookingChildrenBatched(db, [row.id], new Map([[row.id, row.status]])),
    preloadedShowtimeMeta !== undefined
      ? Promise.resolve(preloadedShowtimeMeta)
      : loadShowtimeMetadata(db, row.showtime_id),
  ]);
  if (!showtimeMeta) {
    throw new AppError(500, 'BOOKING_SHOWTIME_MISSING', 'Associated showtime metadata is missing');
  }
  return mapBookingRow(
    row,
    seatsByBookingId.get(row.id) ?? [],
    concessionsByBookingId.get(row.id) ?? [],
    showtimeMeta,
  );
}

function buildNotificationContext(
  booking: Booking,
  showtimeMeta: ShowtimeMetadataRow,
): BookingNotificationContext {
  return {
    bookingCode: booking.bookingCode,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    movieTitle: showtimeMeta.movie_title,
    cinemaName: showtimeMeta.cinema_name,
    screenName: showtimeMeta.screen_name,
    startsAt: toIsoDateTime(showtimeMeta.starts_at),
    totalAmountVnd: booking.totalAmountVnd,
    seats: booking.seats.map((seat) => ({
      seatCode: seat.seatCode,
      seatType: seat.seatType,
      unitPriceVnd: seat.unitPriceVnd,
      ticketQrCode: seat.ticketQrCode,
    })),
    cancellationReason: booking.cancellationReason,
  };
}

function mergeRequestedConcessions(
  items: readonly BookingConcessionInput[],
): Array<{ concessionItemId: string; quantity: number }> {
  const merged = new Map<string, number>();
  for (const item of items) {
    const nextQty = (merged.get(item.concessionItemId) ?? 0) + item.quantity;
    if (nextQty > 20) {
      throw new AppError(
        400,
        'INVALID_CONCESSION_QUANTITY',
        'Quantity per concession item must not exceed 20',
      );
    }
    merged.set(item.concessionItemId, nextQty);
  }
  return Array.from(merged.entries()).map(([concessionItemId, quantity]) => ({
    concessionItemId,
    quantity,
  }));
}

/**
 * Create a Knex-backed repository for bookings, guest ticket lookup, cancellation, and payment webhooks.
 */
export function createKnexBookingsRepository(
  db: Knex,
  policy: Partial<BookingPolicyConfig> = DEFAULT_BOOKING_POLICY,
  now: () => Date = () => new Date(),
  repoOptions: KnexBookingsRepositoryOptions = {},
): BookingsRepository {
  const effectivePolicy: BookingPolicyConfig = {
    ...DEFAULT_BOOKING_POLICY,
    ...policy,
  };
  const guestManageSigningKey = repoOptions.guestManageSigningKey;
  return {
    async createPendingBooking(input) {
      const mergedConcessions = mergeRequestedConcessions(input.concessions);

      return db.transaction(async (trx) => {
        const currentNow = now();
        const nowIso = currentNow.toISOString();

        const showtime = await trx<ShowtimeForBookingRow>('showtimes')
          .select('id', 'cinema_id', 'format', 'starts_at', 'status')
          .where('id', input.showtimeId)
          .forUpdate()
          .first();

        if (!showtime) {
          throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
        }
        if (showtime.status !== 'on_sale') {
          throw new AppError(409, 'SHOWTIME_NOT_ON_SALE', 'Showtime is not currently on sale');
        }
        if (new Date(showtime.starts_at).getTime() <= currentNow.getTime()) {
          throw new AppError(409, 'SHOWTIME_ALREADY_STARTED', 'Showtime has already started');
        }

        await expireOverduePendingBookings(trx, {
          now: currentNow,
          showtimeId: input.showtimeId,
          skipLocked: false,
        });

        const heldSeats = await trx('seat_holds as sh')
          .join('seats as s', 's.id', 'sh.seat_id')
          .select<HeldSeatRow[]>(
            'sh.seat_id',
            's.seat_code',
            's.seat_type',
            'sh.user_id',
            'sh.expires_at',
          )
          .where('sh.showtime_id', input.showtimeId)
          .andWhere('sh.hold_token', input.holdToken)
          .andWhere('sh.expires_at', '>', nowIso)
          .orderBy('s.seat_code', 'asc')
          .forUpdate('sh');

        if (heldSeats.length === 0) {
          throw new AppError(
            409,
            'SEAT_HOLD_EXPIRED',
            'Seat hold is invalid or has expired; please select seats again',
          );
        }

        for (const held of heldSeats) {
          if (held.user_id !== null && held.user_id !== input.userId) {
            throw new AppError(
              409,
              'SEAT_HOLD_OWNERSHIP_MISMATCH',
              'Seat hold belongs to another account',
            );
          }
        }

        // Enforce active pending_payment seat cap to prevent hold -> booking loops from bypassing limits.
        const maxPendingSeats = DEFAULT_SEAT_HOLD_POLICY.maxActiveSeatsPerUser;
        if (input.userId) {
          const userPendingRow = await trx('booking_seats as bs')
            .join('bookings as b', function joinPendingBookingForUserCap() {
              this.on('b.id', '=', 'bs.booking_id').andOn('b.showtime_id', '=', 'bs.showtime_id');
            })
            .where('b.user_id', input.userId)
            .andWhere('b.status', 'pending_payment')
            .andWhere('bs.status', 'pending_payment')
            .andWhere((expiry) => {
              expiry.whereNull('b.payment_expires_at').orWhere('b.payment_expires_at', '>', nowIso);
            })
            .count<{ count: string | number }>('* as count')
            .first();
          const activePendingSeats = Number(userPendingRow?.count ?? 0);
          if (activePendingSeats + heldSeats.length > maxPendingSeats) {
            throw new AppError(
              429,
              'SEAT_HOLD_LIMIT_EXCEEDED',
              'Active seat hold limit exceeded for this account',
            );
          }
        } else {
          const guestPendingRow = await trx('booking_seats as bs')
            .join('bookings as b', function joinPendingBookingForGuestCap() {
              this.on('b.id', '=', 'bs.booking_id').andOn('b.showtime_id', '=', 'bs.showtime_id');
            })
            .whereNull('b.user_id')
            .andWhere('b.status', 'pending_payment')
            .andWhere('bs.status', 'pending_payment')
            .andWhere((expiry) => {
              expiry.whereNull('b.payment_expires_at').orWhere('b.payment_expires_at', '>', nowIso);
            })
            .andWhere((contact) => {
              contact
                .whereRaw('LOWER(b.customer_email) = LOWER(?)', [input.customerEmail])
                .orWhere('b.customer_phone', input.customerPhone);
            })
            .count<{ count: string | number }>('* as count')
            .first();
          const activePendingSeats = Number(guestPendingRow?.count ?? 0);
          if (activePendingSeats + heldSeats.length > maxPendingSeats) {
            throw new AppError(
              429,
              'SEAT_HOLD_LIMIT_EXCEEDED',
              'Active seat hold limit exceeded for this contact',
            );
          }
        }

        const vnDate = getVnDateParts(showtime.starts_at).date;
        const [{ pricingRules, holidayDates }, concessionRows, showtimeMeta] = await Promise.all([
          loadActivePricingContext(trx, {
            formats: [showtime.format],
            cinemaIds: [showtime.cinema_id],
            vnDates: [vnDate],
          }),
          mergedConcessions.length > 0
            ? trx<ConcessionItemRow>('concession_items')
                .select('id', 'name', 'price_vnd')
                .whereIn(
                  'id',
                  mergedConcessions.map((item) => item.concessionItemId),
                )
                .andWhere('is_active', true)
                .where((qb) => {
                  qb.whereNull('cinema_id').orWhere('cinema_id', showtime.cinema_id);
                })
            : Promise.resolve<ConcessionItemRow[]>([]),
          loadShowtimeMetadata(trx, input.showtimeId),
        ]);

        if (!showtimeMeta) {
          throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
        }

        const pricesByType = resolveShowtimeSeatPricesVnd({
          cinemaId: showtime.cinema_id,
          format: showtime.format,
          startsAt: showtime.starts_at,
          pricingRules,
          holidayDates,
        });

        const pricedSeats = heldSeats.map((seat) => {
          const unitPriceVnd = pricesByType[seat.seat_type];
          if (unitPriceVnd === undefined) {
            throw new AppError(
              422,
              'PRICING_NOT_CONFIGURED',
              `Ticket pricing is not configured for ${seat.seat_type} seats`,
            );
          }
          return {
            seatId: seat.seat_id,
            seatCode: seat.seat_code,
            seatType: seat.seat_type,
            unitPriceVnd,
          };
        });

        const concessionMap = new Map(concessionRows.map((row) => [row.id, row]));
        const pricedConcessions = mergedConcessions.map((item) => {
          const found = concessionMap.get(item.concessionItemId);
          if (!found) {
            throw new AppError(
              400,
              'INVALID_CONCESSION_ITEM',
              'One or more selected concession items are unavailable',
            );
          }
          const unitPriceVnd = Number(found.price_vnd);
          return {
            concessionItemId: found.id,
            itemName: found.name,
            quantity: item.quantity,
            unitPriceVnd,
            lineTotalVnd: unitPriceVnd * item.quantity,
          };
        });

        const seatsTotalVnd = pricedSeats.reduce((sum, s) => sum + s.unitPriceVnd, 0);
        const concessionsTotalVnd = pricedConcessions.reduce((sum, c) => sum + c.lineTotalVnd, 0);
        const totalAmountVnd = seatsTotalVnd + concessionsTotalVnd;

        if (totalAmountVnd <= 0) {
          throw new AppError(
            422,
            'INVALID_BOOKING_AMOUNT',
            'Booking total amount must be greater than zero',
          );
        }

        const earliestHoldExpiryMs = Math.min(
          ...heldSeats.map((seat) => new Date(seat.expires_at).getTime()),
        );
        const paymentExpiresAtIso = new Date(earliestHoldExpiryMs).toISOString();

        const generatedGuestToken = input.userId ? null : generateGuestManageToken();

        let insertedBooking: BookingRow | undefined;
        for (let attempt = 0; attempt < MAX_BOOKING_CODE_ATTEMPTS; attempt += 1) {
          const bookingCode = generateBookingCode();
          try {
            const [row] = await trx<BookingRow>('bookings')
              .insert({
                booking_code: bookingCode,
                showtime_id: input.showtimeId,
                cinema_id: showtime.cinema_id,
                user_id: input.userId ?? null,
                customer_name: input.customerName,
                customer_email: input.customerEmail,
                customer_phone: input.customerPhone,
                guest_manage_token_hash: generatedGuestToken?.tokenHash ?? null,
                status: 'pending_payment',
                seats_total_vnd: seatsTotalVnd,
                concessions_total_vnd: concessionsTotalVnd,
                total_amount_vnd: totalAmountVnd,
                payment_expires_at: paymentExpiresAtIso,
              })
              .returning('*');
            insertedBooking = row;
            break;
          } catch (err) {
            const pgErr = getPgErrorInfo(err);
            if (
              pgErr.code === '23505' &&
              pgErr.constraint?.includes('booking_code') &&
              attempt < MAX_BOOKING_CODE_ATTEMPTS - 1
            ) {
              continue;
            }
            throw err;
          }
        }

        if (!insertedBooking) {
          throw new Error('Failed to insert booking row');
        }

        let insertedSeats: BookingSeatRow[];
        try {
          insertedSeats = await trx<BookingSeatRow>('booking_seats')
            .insert(
              pricedSeats.map((seat) => ({
                booking_id: insertedBooking.id,
                showtime_id: input.showtimeId,
                seat_id: seat.seatId,
                seat_code_snapshot: seat.seatCode,
                seat_type_snapshot: seat.seatType,
                unit_price_vnd: seat.unitPriceVnd,
                status: 'pending_payment',
              })),
            )
            .returning('*');
        } catch (err) {
          const pgErr = getPgErrorInfo(err);
          if (pgErr.code === '23505') {
            throw new AppError(
              409,
              'SEAT_ALREADY_BOOKED',
              'One or more selected seats are no longer available',
            );
          }
          throw err;
        }

        const insertedConcessions =
          pricedConcessions.length > 0
            ? await trx<BookingConcessionRow>('booking_concessions')
                .insert(
                  pricedConcessions.map((item) => ({
                    booking_id: insertedBooking.id,
                    concession_item_id: item.concessionItemId,
                    item_name_snapshot: item.itemName,
                    quantity: item.quantity,
                    unit_price_vnd: item.unitPriceVnd,
                    line_total_vnd: item.lineTotalVnd,
                  })),
                )
                .returning('*')
            : [];

        await trx('seat_holds')
          .where('showtime_id', input.showtimeId)
          .andWhere('hold_token', input.holdToken)
          .del();

        const sortedSeats = insertedSeats
          .map((seat) => mapBookingSeatRow(seat, insertedBooking.status))
          .sort((a, b) => a.seatCode.localeCompare(b.seatCode));

        return {
          booking: mapBookingRow(
            insertedBooking,
            sortedSeats,
            insertedConcessions.map(mapBookingConcessionRow),
            showtimeMeta,
          ),
          guestManageToken: generatedGuestToken?.rawToken ?? null,
        };
      });
    },

    async attachPaymentSession(bookingId, paymentTransactionId, paymentExpiresAt) {
      const [updated] = await db<BookingRow>('bookings')
        .where('id', bookingId)
        .andWhere('status', 'pending_payment')
        .update({
          payment_transaction_id: paymentTransactionId,
          payment_expires_at: db.raw(
            'CASE WHEN payment_expires_at IS NULL THEN ?::timestamptz ELSE LEAST(payment_expires_at, ?::timestamptz) END',
            [paymentExpiresAt, paymentExpiresAt],
          ),
          updated_at: db.fn.now(),
        })
        .returning('*');

      if (!updated) {
        throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
      }

      return assembleSingleBooking(db, updated);
    },

    async markBookingPaymentInitFailed(bookingId, reason) {
      await db.transaction(async (trx) => {
        const updated = await trx<BookingRow>('bookings')
          .where('id', bookingId)
          .andWhere('status', 'pending_payment')
          .update({
            status: 'cancelled',
            cancelled_at: trx.fn.now(),
            cancellation_reason: reason.slice(0, 255),
            updated_at: trx.fn.now(),
          })
          .returning('id');

        if (updated.length > 0) {
          await trx('booking_seats')
            .where('booking_id', bookingId)
            .andWhere('status', 'pending_payment')
            .update({ status: 'cancelled' });
        }
      });
    },

    async listBookings(input) {
      const { query } = input;
      const offset = (query.page - 1) * query.pageSize;

      const applyFilters = (qb: Knex.QueryBuilder) => {
        if (input.actorRole === 'customer' || input.actorRole === 'staff') {
          qb.where('user_id', input.actorUserId);
        } else if (input.actorRole === 'manager') {
          qb.where('cinema_id', input.scopedCinemaId);
        } else if (query.cinemaId) {
          qb.where('cinema_id', query.cinemaId);
        }

        if (query.showtimeId) {
          qb.andWhere('showtime_id', query.showtimeId);
        }
        if (query.status) {
          qb.andWhere('status', query.status);
        }
        if (query.bookingCode) {
          qb.andWhere('booking_code', query.bookingCode);
        }
      };

      const [countRow, rows] = await Promise.all([
        db('bookings').modify(applyFilters).count<{ count: string | number }>('* as count').first(),
        db<BookingRow>('bookings')
          .select<BookingRow[]>('*')
          .modify(applyFilters)
          .orderBy('created_at', 'desc')
          .orderBy('id', 'desc')
          .limit(query.pageSize)
          .offset(offset) as Promise<BookingRow[]>,
      ]);

      const totalItems = Number(countRow?.count ?? 0);
      const [{ seatsByBookingId, concessionsByBookingId }, showtimeMetaById] = await Promise.all([
        loadBookingChildrenBatched(
          db,
          rows.map((row) => row.id),
          new Map(rows.map((row) => [row.id, row.status])),
        ),
        loadShowtimeMetadataBatched(
          db,
          rows.map((row) => row.showtime_id),
        ),
      ]);

      return {
        data: rows.map((row) => {
          const showtimeMeta = showtimeMetaById.get(row.showtime_id);
          if (!showtimeMeta) {
            throw new AppError(
              500,
              'BOOKING_SHOWTIME_MISSING',
              'Associated showtime metadata is missing',
            );
          }
          return mapBookingRow(
            row,
            seatsByBookingId.get(row.id) ?? [],
            concessionsByBookingId.get(row.id) ?? [],
            showtimeMeta,
          );
        }),
        pagination: buildPaginationMeta(query.page, query.pageSize, totalItems),
      };
    },

    async getBookingByCode(bookingCode, access) {
      const query = db<BookingRow>('bookings').select('*').where('booking_code', bookingCode);

      if (access.role === 'customer' || access.role === 'staff') {
        query.andWhere('user_id', access.userId);
      } else if (access.role === 'manager') {
        if (!access.cinemaId) {
          return null;
        }
        query.andWhere('cinema_id', access.cinemaId);
      }

      let row = await query.first();
      if (!row) {
        return null;
      }

      const currentNow = now();
      if (isPendingBookingOverdue(row, currentNow)) {
        const expired = await expireOverduePendingBookings(db, {
          now: currentNow,
          bookingId: row.id,
          skipLocked: true,
        });
        if (expired.expiredBookings > 0) {
          row = (await db<BookingRow>('bookings').select('*').where('id', row.id).first()) ?? row;
        }
      }

      return assembleSingleBooking(db, row);
    },

    async lookupPublicBooking(bookingCode, guestManageToken) {
      let row = await db<BookingRow>('bookings')
        .select('*')
        .where('booking_code', bookingCode)
        .first();

      if (!row) {
        return null;
      }

      const currentNow = now();
      let canManage = false;
      if (guestManageToken !== undefined) {
        if (
          row.user_id !== null ||
          !row.guest_manage_token_hash ||
          !verifyGuestAccessToken({
            rawToken: guestManageToken,
            bookingCode: row.booking_code,
            storedHash: row.guest_manage_token_hash,
            ...(guestManageSigningKey !== undefined ? { signingKey: guestManageSigningKey } : {}),
            now: currentNow,
          })
        ) {
          return null;
        }
        canManage = true;
      }

      if (isPendingBookingOverdue(row, currentNow)) {
        const expired = await expireOverduePendingBookings(db, {
          now: currentNow,
          bookingId: row.id,
          skipLocked: true,
        });
        if (expired.expiredBookings > 0) {
          row = (await db<BookingRow>('bookings').select('*').where('id', row.id).first()) ?? row;
        }
      }

      const booking = await assembleSingleBooking(db, row);
      const exposeEntryQr = canManage && booking.status === 'confirmed';

      return {
        bookingCode: booking.bookingCode,
        showtimeId: booking.showtimeId,
        cinemaId: booking.cinemaId,
        showtime: booking.showtime,
        status: booking.status,
        maskedCustomerName: maskCustomerName(booking.customerName),
        maskedCustomerEmail: maskCustomerEmail(booking.customerEmail),
        maskedCustomerPhone: maskCustomerPhone(booking.customerPhone),
        seatsTotalVnd: booking.seatsTotalVnd,
        concessionsTotalVnd: booking.concessionsTotalVnd,
        totalAmountVnd: booking.totalAmountVnd,
        confirmedAt: booking.confirmedAt,
        canManage,
        seats: booking.seats.map((seat) => ({
          ...seat,
          ticketQrCode: exposeEntryQr && seat.status === 'confirmed' ? seat.ticketQrCode : null,
        })),
        concessions: booking.concessions,
      };
    },

    async cancelBooking(input) {
      return db.transaction(async (trx) => {
        const bookingRow = await trx<BookingRow>('bookings')
          .select('*')
          .where('booking_code', input.bookingCode)
          .forUpdate()
          .first();

        if (!bookingRow) {
          throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
        }

        const currentTime = now();
        if (input.actor) {
          const { role, userId, cinemaId } = input.actor;
          if (role === 'staff') {
            throw new AppError(
              403,
              'AUTH_FORBIDDEN_ROLE',
              'Staff accounts are not permitted to cancel bookings',
            );
          }
          if (role === 'customer' && bookingRow.user_id !== userId) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
          }
          if (role === 'manager') {
            if (!cinemaId) {
              throw new AppError(
                403,
                'AUTH_CINEMA_SCOPE_REQUIRED',
                'Assigned cinema scope is required',
              );
            }
            if (bookingRow.cinema_id !== cinemaId) {
              throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
            }
          }
        } else {
          if (
            bookingRow.user_id !== null ||
            !bookingRow.guest_manage_token_hash ||
            typeof input.guestManageToken !== 'string' ||
            !verifyGuestAccessToken({
              rawToken: input.guestManageToken,
              bookingCode: bookingRow.booking_code,
              storedHash: bookingRow.guest_manage_token_hash,
              ...(guestManageSigningKey !== undefined ? { signingKey: guestManageSigningKey } : {}),
              now: currentTime,
            })
          ) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
          }
        }

        const [showtimeMeta, seatRows] = await Promise.all([
          loadShowtimeMetadata(trx, bookingRow.showtime_id),
          trx<BookingSeatRow>('booking_seats')
            .select('*')
            .where('booking_id', bookingRow.id)
            .orderBy('seat_code_snapshot', 'asc'),
        ]);

        if (!showtimeMeta) {
          throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
        }

        const hasCheckedInSeat = seatRows.some((seat) => seat.checked_in_at !== null);
        const decision = evaluateBookingCancellationPolicy({
          bookingStatus: bookingRow.status,
          showtimeStatus: showtimeMeta.status,
          showtimeStartsAt: showtimeMeta.starts_at,
          hasCheckedInSeat,
          now: currentTime,
          minHoursBeforeShowtime: effectivePolicy.cancelMinHoursBeforeShowtime,
        });

        if (!decision.allowed) {
          throw new AppError(409, decision.code, decision.message);
        }

        const reason = input.reason?.trim() || 'Cancelled by customer';
        const [updatedRow] = await trx<BookingRow>('bookings')
          .where('id', bookingRow.id)
          .update({
            status: 'cancelled',
            cancelled_at: trx.fn.now(),
            cancellation_reason: reason,
            updated_at: trx.fn.now(),
          })
          .returning('*');

        if (!updatedRow) {
          throw new AppError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
        }

        await trx('booking_seats').where('booking_id', bookingRow.id).update({
          status: 'cancelled',
        });

        const booking = await assembleSingleBooking(trx, updatedRow, showtimeMeta);
        return {
          booking,
          previousStatus: bookingRow.status,
          notificationContext: buildNotificationContext(booking, showtimeMeta),
        };
      });
    },

    async getShowtimeCinemaId(showtimeId) {
      const row = await db<{ cinema_id: string }>('showtimes')
        .select('cinema_id')
        .where('id', showtimeId)
        .first();
      return row?.cinema_id ?? null;
    },

    async checkInTicket(input) {
      return db.transaction(async (trx) => {
        const selectedShowtime = await loadShowtimeMetadata(trx, input.showtimeId);
        if (!selectedShowtime) {
          throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
        }

        if (input.actorRole !== 'admin') {
          if (!input.scopedCinemaId) {
            throw new AppError(
              403,
              'AUTH_CINEMA_SCOPE_REQUIRED',
              'Assigned cinema scope is required',
            );
          }
          if (selectedShowtime.cinema_id !== input.scopedCinemaId) {
            throw new AppError(
              403,
              'AUTH_CINEMA_SCOPE_FORBIDDEN',
              'Access denied for the requested cinema',
            );
          }
        }

        const foundSeat = await trx<Pick<BookingSeatRow, 'id' | 'booking_id'>>('booking_seats')
          .select('id', 'booking_id')
          .where('ticket_qr_code', input.ticketQrCode)
          .first();

        if (!foundSeat) {
          throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket QR code not found');
        }

        // Lock bookings before booking_seats to match cancelBooking/webhook lock order.
        const bookingRow = await trx<BookingRow>('bookings')
          .select('*')
          .where('id', foundSeat.booking_id)
          .forUpdate()
          .first();

        const seatRow = await trx<BookingSeatRow>('booking_seats')
          .select('*')
          .where('id', foundSeat.id)
          .forUpdate()
          .first();

        if (!bookingRow || !seatRow) {
          throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket QR code not found');
        }

        if (input.actorRole !== 'admin' && bookingRow.cinema_id !== input.scopedCinemaId) {
          throw new AppError(
            403,
            'AUTH_CINEMA_SCOPE_FORBIDDEN',
            'Ticket belongs to a different cinema',
          );
        }

        if (
          seatRow.showtime_id !== input.showtimeId ||
          bookingRow.showtime_id !== input.showtimeId
        ) {
          throw new AppError(
            422,
            'TICKET_SHOWTIME_MISMATCH',
            'Ticket does not belong to the selected showtime',
          );
        }

        const currentTime = now();
        const decision = evaluateTicketCheckInPolicy({
          bookingStatus: bookingRow.status,
          seatStatus: seatRow.status,
          checkedInAt: seatRow.checked_in_at,
          showtimeStatus: selectedShowtime.status,
          showtimeStartsAt: selectedShowtime.starts_at,
          showtimeEndsAt: selectedShowtime.ends_at,
          now: currentTime,
          openMinutesBeforeShowtime: effectivePolicy.checkInOpenMinutesBeforeShowtime,
        });

        if (!decision.allowed) {
          throw new AppError(409, decision.code, decision.message);
        }

        const [updatedSeat] = await trx<BookingSeatRow>('booking_seats')
          .where('id', seatRow.id)
          .andWhere('status', 'confirmed')
          .whereNull('checked_in_at')
          .update({
            checked_in_at: currentTime.toISOString(),
            checked_in_by: input.actorUserId,
          })
          .returning('*');

        if (!updatedSeat || !updatedSeat.checked_in_at || !updatedSeat.checked_in_by) {
          throw new AppError(
            409,
            'TICKET_ALREADY_CHECKED_IN',
            'Ticket has already been checked in',
          );
        }

        const actor = await trx<{ full_name: string }>('users')
          .select('full_name')
          .where('id', input.actorUserId)
          .first();

        return {
          bookingCode: bookingRow.booking_code,
          bookingSeatId: updatedSeat.id,
          showtimeId: updatedSeat.showtime_id,
          cinemaId: bookingRow.cinema_id,
          ticketQrCode: updatedSeat.ticket_qr_code ?? input.ticketQrCode,
          seatCode: updatedSeat.seat_code_snapshot,
          seatType: updatedSeat.seat_type_snapshot,
          customerName: bookingRow.customer_name,
          movieTitle: selectedShowtime.movie_title,
          cinemaName: selectedShowtime.cinema_name,
          screenName: selectedShowtime.screen_name,
          startsAt: toIsoDateTime(selectedShowtime.starts_at),
          checkedInAt: toIsoDateTime(updatedSeat.checked_in_at),
          checkedInBy: updatedSeat.checked_in_by,
          checkedInByName: actor?.full_name ?? null,
        };
      });
    },

    async processPaymentWebhook(payload) {
      return db.transaction(async (trx) => {
        const bookingRow = await trx<BookingRow>('bookings')
          .select('*')
          .where('id', payload.bookingId)
          .forUpdate()
          .first();

        if (!bookingRow || bookingRow.booking_code !== payload.bookingCode) {
          throw new AppError(404, 'BOOKING_NOT_FOUND', 'Referenced booking not found');
        }

        if (Number(bookingRow.total_amount_vnd) !== payload.amountVnd) {
          throw new AppError(
            400,
            'PAYMENT_AMOUNT_MISMATCH',
            'Webhook payment amount does not match booking total',
          );
        }

        const claimedResult = await trx.raw<{ rows: Array<{ event_id: string }> }>(
          `
            INSERT INTO processed_webhook_events (event_id, source_service, event_type, booking_id)
            VALUES (?, 'payment', ?, ?)
            ON CONFLICT (event_id) DO NOTHING
            RETURNING event_id
          `,
          [payload.eventId, payload.eventType, bookingRow.id],
        );

        if (claimedResult.rows.length === 0) {
          return {
            status: 'duplicate',
            eventId: payload.eventId,
          };
        }

        if (payload.eventType === 'payment.succeeded' && payload.status === 'succeeded') {
          if (bookingRow.status !== 'pending_payment') {
            const currentBooking = await assembleSingleBooking(trx, bookingRow);
            const isSameConfirmedPayment =
              bookingRow.status === 'confirmed' &&
              bookingRow.payment_transaction_id === payload.transactionId;
            return {
              status: 'processed',
              eventId: payload.eventId,
              transition: 'noop',
              booking: currentBooking,
              ...(isSameConfirmedPayment
                ? {}
                : {
                    latePaymentReconciliation: {
                      bookingId: bookingRow.id,
                      bookingCode: bookingRow.booking_code,
                      bookingStatus: bookingRow.status,
                      paymentTransactionId: payload.transactionId,
                      eventId: payload.eventId,
                      amountVnd: payload.amountVnd,
                    },
                  }),
            };
          }

          const [updatedBooking] = await trx<BookingRow>('bookings')
            .where('id', bookingRow.id)
            .update({
              status: 'confirmed',
              payment_transaction_id: payload.transactionId,
              confirmed_at: payload.occurredAt,
              updated_at: trx.fn.now(),
            })
            .returning('*');

          if (!updatedBooking) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Referenced booking not found');
          }

          const seatRows = await trx<BookingSeatRow>('booking_seats')
            .select('*')
            .where('booking_id', bookingRow.id)
            .orderBy('seat_code_snapshot', 'asc');

          for (const seat of seatRows) {
            if (seat.ticket_qr_code) {
              await trx('booking_seats').where('id', seat.id).update({
                status: 'confirmed',
                ticket_qr_code: seat.ticket_qr_code,
              });
              continue;
            }

            let updated = false;
            for (let attempt = 0; attempt < MAX_TICKET_QR_ATTEMPTS; attempt += 1) {
              const qrCode = generateTicketQrCode();
              try {
                await trx('booking_seats').where('id', seat.id).update({
                  status: 'confirmed',
                  ticket_qr_code: qrCode,
                });
                updated = true;
                break;
              } catch (err) {
                const pgErr = getPgErrorInfo(err);
                if (
                  pgErr.code === '23505' &&
                  pgErr.constraint?.includes('ticket_qr_code') &&
                  attempt < MAX_TICKET_QR_ATTEMPTS - 1
                ) {
                  continue;
                }
                throw err;
              }
            }
            if (!updated) {
              throw new Error('Failed to generate unique ticket QR code');
            }
          }

          const [showtimeMeta, { seatsByBookingId, concessionsByBookingId }] = await Promise.all([
            loadShowtimeMetadata(trx, updatedBooking.showtime_id),
            loadBookingChildrenBatched(
              trx,
              [updatedBooking.id],
              new Map([[updatedBooking.id, updatedBooking.status]]),
            ),
          ]);
          if (!showtimeMeta) {
            throw new AppError(
              500,
              'BOOKING_SHOWTIME_MISSING',
              'Associated showtime metadata is missing',
            );
          }
          const booking = mapBookingRow(
            updatedBooking,
            seatsByBookingId.get(updatedBooking.id) ?? [],
            concessionsByBookingId.get(updatedBooking.id) ?? [],
            showtimeMeta,
          );

          let notificationContext: BookingNotificationContext | undefined;
          if (showtimeMeta) {
            const baseNotificationContext = buildNotificationContext(booking, showtimeMeta);
            if (
              updatedBooking.user_id === null &&
              updatedBooking.guest_manage_token_hash &&
              guestManageSigningKey
            ) {
              const issued = issueSignedGuestManageToken({
                bookingCode: updatedBooking.booking_code,
                storedHash: updatedBooking.guest_manage_token_hash,
                signingKey: guestManageSigningKey,
                showtimeEndsAt: showtimeMeta.ends_at,
                now: now(),
                graceHoursAfterShowtime: effectivePolicy.guestManageGraceHoursAfterShowtime,
              });
              notificationContext = {
                ...baseNotificationContext,
                guestManageToken: issued.rawToken,
                guestManageExpiresAt: issued.expiresAt,
              };
            } else {
              notificationContext = {
                ...baseNotificationContext,
                guestManageToken: null,
                guestManageExpiresAt: null,
              };
            }
          }

          return {
            status: 'processed',
            eventId: payload.eventId,
            transition: 'confirmed',
            booking,
            ...(notificationContext ? { notificationContext } : {}),
          };
        }

        if (payload.eventType === 'payment.failed' || payload.eventType === 'payment.cancelled') {
          if (bookingRow.status !== 'pending_payment') {
            const currentBooking = await assembleSingleBooking(trx, bookingRow);
            return {
              status: 'processed',
              eventId: payload.eventId,
              transition: 'noop',
              booking: currentBooking,
            };
          }

          const reason =
            payload.failureReason?.trim() ||
            (payload.eventType === 'payment.cancelled'
              ? 'Payment cancelled by customer'
              : 'Payment failed');

          const [updatedBooking] = await trx<BookingRow>('bookings')
            .where('id', bookingRow.id)
            .update({
              status: 'cancelled',
              payment_transaction_id: payload.transactionId,
              cancelled_at: payload.occurredAt,
              cancellation_reason: reason.slice(0, 255),
              updated_at: trx.fn.now(),
            })
            .returning('*');

          if (!updatedBooking) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Referenced booking not found');
          }

          await trx('booking_seats').where('booking_id', bookingRow.id).update({
            status: 'cancelled',
          });

          const booking = await assembleSingleBooking(trx, updatedBooking);
          return {
            status: 'processed',
            eventId: payload.eventId,
            transition: payload.eventType === 'payment.cancelled' ? 'cancelled' : 'failed',
            booking,
          };
        }

        if (payload.eventType === 'payment.refunded') {
          if (bookingRow.status !== 'confirmed' && bookingRow.status !== 'cancelled') {
            const currentBooking = await assembleSingleBooking(trx, bookingRow);
            return {
              status: 'processed',
              eventId: payload.eventId,
              transition: 'noop',
              booking: currentBooking,
            };
          }

          const checkedInSeat = await trx<Pick<BookingSeatRow, 'id'>>('booking_seats')
            .select('id')
            .where('booking_id', bookingRow.id)
            .whereNotNull('checked_in_at')
            .first();
          if (checkedInSeat) {
            const currentBooking = await assembleSingleBooking(trx, bookingRow);
            return {
              status: 'processed',
              eventId: payload.eventId,
              transition: 'noop',
              booking: currentBooking,
              checkedInRefundConflict: {
                bookingId: bookingRow.id,
                bookingCode: bookingRow.booking_code,
                bookingStatus: bookingRow.status,
                paymentTransactionId: payload.transactionId,
                eventId: payload.eventId,
                amountVnd: payload.amountVnd,
              },
            };
          }

          const [updatedBooking] = await trx<BookingRow>('bookings')
            .where('id', bookingRow.id)
            .update({
              status: 'refunded',
              updated_at: trx.fn.now(),
            })
            .returning('*');

          if (!updatedBooking) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Referenced booking not found');
          }

          await trx('booking_seats').where('booking_id', bookingRow.id).update({
            status: 'refunded',
          });

          const booking = await assembleSingleBooking(trx, updatedBooking);
          return {
            status: 'processed',
            eventId: payload.eventId,
            transition: 'refunded',
            booking,
          };
        }

        const currentBooking = await assembleSingleBooking(trx, bookingRow);
        return {
          status: 'processed',
          eventId: payload.eventId,
          transition: 'noop',
          booking: currentBooking,
        };
      });
    },

    async enqueueTicketNotificationRetry(input) {
      const currentNow = now();
      const nextRetryAt = new Date(
        currentNow.getTime() + DEFAULT_TICKET_NOTIFICATION_RETRY_BASE_DELAY_MS,
      ).toISOString();

      await db('booking_notification_outbox')
        .insert({
          booking_id: input.bookingId,
          event_id: input.eventId,
          booking_code: input.bookingCode,
          recipient_email: input.recipientEmail,
          recipient_name: input.recipientName,
          payload: JSON.stringify(input.payload),
          status: 'pending',
          attempts: 1,
          next_retry_at: nextRetryAt,
          last_error: input.lastError.slice(0, 500),
          sent_at: null,
          updated_at: currentNow.toISOString(),
        })
        .onConflict('booking_id')
        .merge({
          event_id: input.eventId,
          booking_code: input.bookingCode,
          recipient_email: input.recipientEmail,
          recipient_name: input.recipientName,
          payload: JSON.stringify(input.payload),
          status: 'pending',
          attempts: 1,
          next_retry_at: nextRetryAt,
          last_error: input.lastError.slice(0, 500),
          sent_at: null,
          updated_at: currentNow.toISOString(),
        });
    },
  };
}

interface OutboxRetryRow {
  id: string;
  booking_id: string;
  event_id: string;
  booking_code: string;
  recipient_email: string;
  recipient_name: string;
  payload: unknown;
  attempts: number | string;
}

/**
 * Claim due booking_notification_outbox rows with FOR UPDATE SKIP LOCKED and retry
 * sending ticket QR emails outside any DB transaction using bounded exponential backoff.
 */
export async function retryDueTicketNotifications(
  db: Knex,
  options: RetryDueTicketNotificationsOptions,
): Promise<TicketNotificationRetrySummary> {
  const currentNow = options.now ?? new Date();
  const batchSize = options.batchSize ?? DEFAULT_TICKET_NOTIFICATION_RETRY_BATCH_SIZE;
  const maxAttempts = options.maxAttempts ?? DEFAULT_TICKET_NOTIFICATION_MAX_ATTEMPTS;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_TICKET_NOTIFICATION_RETRY_BASE_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_TICKET_NOTIFICATION_RETRY_MAX_DELAY_MS;

  const nowIso = currentNow.toISOString();
  const leaseMs = Math.max(batchSize * 10_000, 60_000);
  const leaseUntilIso = new Date(currentNow.getTime() + leaseMs).toISOString();

  const claimed = await db.raw<{ rows?: OutboxRetryRow[] }>(
    `
      WITH due_notifications AS (
        SELECT id
        FROM booking_notification_outbox
        WHERE status = 'pending'
          AND next_retry_at IS NOT NULL
          AND next_retry_at <= ?
          AND attempts < ?
        ORDER BY next_retry_at ASC, id ASC
        LIMIT ?
        FOR UPDATE SKIP LOCKED
      )
      UPDATE booking_notification_outbox AS bno
      SET next_retry_at = ?,
          updated_at = NOW()
      FROM due_notifications AS dn
      WHERE bno.id = dn.id
        AND bno.status = 'pending'
      RETURNING
        bno.id,
        bno.booking_id,
        bno.event_id,
        bno.booking_code,
        bno.recipient_email,
        bno.recipient_name,
        bno.payload,
        bno.attempts
    `,
    [nowIso, maxAttempts, batchSize, leaseUntilIso],
  );

  const rows = claimed.rows ?? [];
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    if (options.shouldStop?.()) {
      break;
    }

    const parsedPayload =
      typeof row.payload === 'string'
        ? (JSON.parse(row.payload) as Record<string, unknown>)
        : ((row.payload ?? {}) as Record<string, unknown>);
    const nextAttempts = Number(row.attempts ?? 0) + 1;

    try {
      await options.sendNotification(
        {
          type: 'booking_ticket',
          recipientEmail: row.recipient_email,
          recipientName: row.recipient_name,
          bookingCode: row.booking_code,
          payload: parsedPayload,
        },
        { requestId: `ticket-retry-${row.id}` },
      );

      await db('booking_notification_outbox').where('id', row.id).update({
        status: 'sent',
        attempts: nextAttempts,
        sent_at: currentNow.toISOString(),
        next_retry_at: null,
        last_error: null,
        updated_at: currentNow.toISOString(),
      });
      sent += 1;
    } catch (err) {
      const errorMessage = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      const exhausted = nextAttempts >= maxAttempts;
      const delayMs = Math.min(baseDelayMs * 2 ** Math.max(0, nextAttempts - 1), maxDelayMs);
      const nextRetryAt = exhausted ? null : new Date(currentNow.getTime() + delayMs).toISOString();

      await db('booking_notification_outbox')
        .where('id', row.id)
        .update({
          status: exhausted ? 'failed' : 'pending',
          attempts: nextAttempts,
          next_retry_at: nextRetryAt,
          last_error: errorMessage,
          updated_at: currentNow.toISOString(),
        });
      failed += 1;
    }
  }

  return { claimed: rows.length, sent, failed };
}
