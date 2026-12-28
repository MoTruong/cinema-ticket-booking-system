import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type {
  CreateShowtimeRequest,
  HoldSeatsResponse,
  ScreenFormat,
  SeatAvailabilityStatus,
  SeatType,
  Showtime,
  ShowtimeAttendeeItem,
  ShowtimeAttendeeListQuery,
  ShowtimeAttendeesResponse,
  ShowtimeSeatItem,
  ShowtimeSeatMapResponse,
  ShowtimeStatus,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import type { SeatHoldPolicyConfig } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { validateSeatSelection, type SeatLayoutNode } from '../lib/orphan-seat.js';
import { resolveShowtimeSeatPricesVnd } from '../lib/pricing-resolver.js';
import { assertValidShowtimeStatusTransition } from '../lib/showtime-status.js';
import {
  buildPaginationMeta,
  escapeLikePattern,
  toIsoDateTime,
  toNullableIsoDateTime,
} from '../lib/sql.js';
import { getVnDateParts } from '../lib/time-slot.js';
import { expireOverduePendingBookings } from './booking-expiration.js';
import { loadActivePricingContext } from './pricing-context.js';

export const DEFAULT_SEAT_HOLD_POLICY: SeatHoldPolicyConfig = {
  holdTtlSeconds: 600,
  rateLimitWindowMs: 60_000,
  rateLimitMax: 20,
  maxActiveSeatsPerUser: 8,
  maxActiveSeatsPerIp: 16,
};

export interface HoldSeatsInput {
  showtimeId: string;
  seatIds: readonly string[];
  holdToken?: string;
  userId?: string;
  ipAddress?: string;
}

export interface CreateShowtimeInput extends CreateShowtimeRequest {
  createdBy: string;
}

export interface ListShowtimeAttendeesInput {
  showtimeId: string;
  scopedCinemaId?: string | null;
  query: ShowtimeAttendeeListQuery;
}

export interface SeatHoldsShowtimesRepository {
  getShowtimeSeatMap(
    showtimeId: string,
    holdToken?: string,
  ): Promise<ShowtimeSeatMapResponse | null>;
  listShowtimeAttendees(
    input: ListShowtimeAttendeesInput,
  ): Promise<ShowtimeAttendeesResponse | null>;
  holdSeats(input: HoldSeatsInput): Promise<HoldSeatsResponse>;
  releaseSeatHolds(holdToken: string, userId?: string): Promise<number>;
  getShowtimeCinemaId(showtimeId: string): Promise<string | null>;
  createShowtime(input: CreateShowtimeInput): Promise<Showtime>;
  updateShowtimeStatus(showtimeId: string, status: ShowtimeStatus): Promise<Showtime>;
}

interface ShowtimeRow {
  id: string;
  movie_id: string;
  cinema_id: string;
  screen_id: string;
  format: ScreenFormat;
  starts_at: Date | string;
  ends_at: Date | string;
  status: ShowtimeStatus;
  created_by: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ShowtimeScreenHeaderRow {
  id: string;
  cinema_id: string;
  screen_id: string;
  format: ScreenFormat;
  starts_at: Date | string;
  screen_name: string;
  row_count: number;
  col_count: number;
}

interface SeatOccupancyRow {
  seat_id: string;
  row_label: string;
  seat_number: number;
  seat_code: string;
  grid_row: number;
  grid_col: number;
  seat_type: SeatType;
  pair_group_code: string | null;
  active_hold_token: string | null;
  active_booking_seat_id: string | null;
  active_booking_seat_status: string | null;
}

interface CinemaLookupRow {
  id: string;
  is_active: boolean;
}

interface ScreenLookupRow {
  id: string;
  cinema_id: string;
  supported_formats: string[];
  is_active: boolean;
}

interface ShowtimeScopeRow {
  id: string;
  cinema_id: string;
}

interface ShowtimeAttendeesSummaryRow {
  total_valid_tickets: string | number;
  checked_in_count: string | number;
}

interface ShowtimeAttendeeRow {
  booking_seat_id: string;
  booking_id: string;
  booking_code: string;
  seat_id: string;
  seat_code_snapshot: string;
  seat_type_snapshot: SeatType;
  ticket_qr_code: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  checked_in_at: Date | string | null;
  checked_in_by: string | null;
  checked_in_by_name: string | null;
  booking_confirmed_at: Date | string | null;
}

function mapShowtimeAttendeeRow(row: ShowtimeAttendeeRow): ShowtimeAttendeeItem {
  return {
    bookingSeatId: row.booking_seat_id,
    bookingId: row.booking_id,
    bookingCode: row.booking_code,
    seatId: row.seat_id,
    seatCode: row.seat_code_snapshot,
    seatType: row.seat_type_snapshot,
    ticketQrCode: row.ticket_qr_code,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    checkInStatus: row.checked_in_at !== null ? 'checked_in' : 'not_checked_in',
    checkedInAt: toNullableIsoDateTime(row.checked_in_at),
    checkedInBy: row.checked_in_by,
    checkedInByName: row.checked_in_by_name,
    bookingConfirmedAt: toNullableIsoDateTime(row.booking_confirmed_at),
  };
}

function getPgErrorCode(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) {
    return undefined;
  }
  const record = err as { code?: unknown; cause?: unknown };
  if (typeof record.code === 'string') {
    return record.code;
  }
  if (typeof record.cause === 'object' && record.cause !== null) {
    const causeCode = (record.cause as { code?: unknown }).code;
    if (typeof causeCode === 'string') {
      return causeCode;
    }
  }
  return undefined;
}

function normalizeClientIp(rawIp: string | undefined): string | null {
  if (!rawIp) {
    return null;
  }
  const trimmed = rawIp.trim();
  const normalized = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  return isIP(normalized) !== 0 ? normalized : null;
}

function mapShowtimeRow(row: ShowtimeRow): Showtime {
  return {
    id: row.id,
    movieId: row.movie_id,
    cinemaId: row.cinema_id,
    screenId: row.screen_id,
    format: row.format,
    startsAt: toIsoDateTime(row.starts_at),
    endsAt: toIsoDateTime(row.ends_at),
    status: row.status,
    createdAt: toIsoDateTime(row.created_at),
    updatedAt: toIsoDateTime(row.updated_at),
  };
}

async function queryScreenSeatsWithOccupancy(
  db: Knex | Knex.Transaction,
  showtimeId: string,
  screenId: string,
  nowIso: string,
): Promise<SeatOccupancyRow[]> {
  const activeBookingSeats = db('booking_seats as bs')
    .join('bookings as b', function joinBookingForSeat() {
      this.on('b.id', '=', 'bs.booking_id').andOn('b.showtime_id', '=', 'bs.showtime_id');
    })
    .select('bs.id', 'bs.seat_id', 'bs.status')
    .where('bs.showtime_id', showtimeId)
    .andWhere((qb) => {
      qb.where((confirmed) => {
        confirmed.where('bs.status', 'confirmed').andWhere('b.status', 'confirmed');
      }).orWhere((pending) => {
        pending
          .where('bs.status', 'pending_payment')
          .andWhere('b.status', 'pending_payment')
          .andWhere((expiry) => {
            expiry.whereNull('b.payment_expires_at').orWhere('b.payment_expires_at', '>', nowIso);
          });
      });
    })
    .as('abs');

  return db<SeatOccupancyRow>('seats as s')
    .select(
      's.id as seat_id',
      's.row_label',
      's.seat_number',
      's.seat_code',
      's.grid_row',
      's.grid_col',
      's.seat_type',
      's.pair_group_code',
      'sh.hold_token as active_hold_token',
      'abs.id as active_booking_seat_id',
      'abs.status as active_booking_seat_status',
    )
    .leftJoin('seat_holds as sh', function joinActiveHold() {
      this.on('sh.seat_id', '=', 's.id')
        .andOnVal('sh.showtime_id', '=', showtimeId)
        .andOnVal('sh.expires_at', '>', nowIso);
    })
    .leftJoin(activeBookingSeats, 'abs.seat_id', 's.id')
    .where('s.screen_id', screenId)
    .andWhere('s.is_active', true)
    .orderBy('s.grid_row', 'asc')
    .orderBy('s.grid_col', 'asc');
}

/**
 * Create a Knex-backed repository for showtime seat maps, atomic seat holds, and showtime lifecycle ops.
 */
export function createKnexSeatHoldsShowtimesRepository(
  db: Knex,
  policy: SeatHoldPolicyConfig = DEFAULT_SEAT_HOLD_POLICY,
  now: () => Date = () => new Date(),
): SeatHoldsShowtimesRepository {
  return {
    async getShowtimeSeatMap(showtimeId, holdToken) {
      const header = await db('showtimes')
        .join('screens', 'screens.id', 'showtimes.screen_id')
        .select<ShowtimeScreenHeaderRow>(
          'showtimes.id',
          'showtimes.cinema_id',
          'showtimes.screen_id',
          'showtimes.format',
          'showtimes.starts_at',
          'screens.name as screen_name',
          'screens.row_count',
          'screens.col_count',
        )
        .where('showtimes.id', showtimeId)
        .first();

      if (!header) {
        return null;
      }

      const currentNow = now();
      const nowIso = currentNow.toISOString();
      const vnDate = getVnDateParts(header.starts_at).date;

      const [seatRows, { pricingRules, holidayDates }] = await Promise.all([
        queryScreenSeatsWithOccupancy(db, showtimeId, header.screen_id, nowIso),
        loadActivePricingContext(db, {
          formats: [header.format],
          cinemaIds: [header.cinema_id],
          vnDates: [vnDate],
        }),
      ]);

      const pricesByType = resolveShowtimeSeatPricesVnd({
        cinemaId: header.cinema_id,
        format: header.format,
        startsAt: header.starts_at,
        pricingRules,
        holidayDates,
      });

      const seats: ShowtimeSeatItem[] = seatRows.map((row) => {
        const priceVnd = pricesByType[row.seat_type];
        if (priceVnd === undefined) {
          throw new AppError(
            422,
            'PRICING_NOT_CONFIGURED',
            `Ticket pricing is not configured for ${row.seat_type} seats`,
          );
        }

        const status: SeatAvailabilityStatus =
          row.active_booking_seat_status === 'confirmed'
            ? 'booked'
            : row.active_booking_seat_id || row.active_hold_token
              ? 'held'
              : 'available';

        return {
          seatId: row.seat_id,
          rowLabel: row.row_label,
          seatNumber: Number(row.seat_number),
          seatCode: row.seat_code,
          gridRow: Number(row.grid_row),
          gridCol: Number(row.grid_col),
          seatType: row.seat_type,
          pairGroupCode: row.pair_group_code,
          status,
          priceVnd,
          heldByCurrentSession: Boolean(
            holdToken && status === 'held' && row.active_hold_token === holdToken,
          ),
        };
      });

      return {
        showtimeId: header.id,
        screenId: header.screen_id,
        screenName: header.screen_name,
        rowCount: Number(header.row_count),
        colCount: Number(header.col_count),
        seats,
        serverTime: nowIso,
      };
    },

    async listShowtimeAttendees(input) {
      const showtimeQuery = db<ShowtimeScopeRow>('showtimes')
        .select('id', 'cinema_id')
        .where('id', input.showtimeId);
      if (input.scopedCinemaId) {
        showtimeQuery.andWhere('cinema_id', input.scopedCinemaId);
      }

      const showtime = await showtimeQuery.first();
      if (!showtime) {
        return null;
      }

      const buildConfirmedAttendeesBase = () =>
        db('booking_seats as bs')
          .join('bookings as b', function joinConfirmedBooking() {
            this.on('b.id', '=', 'bs.booking_id').andOn('b.showtime_id', '=', 'bs.showtime_id');
          })
          .where('bs.showtime_id', input.showtimeId)
          .andWhere('bs.status', 'confirmed')
          .andWhere('b.status', 'confirmed');

      const filteredBase = buildConfirmedAttendeesBase();
      if (input.query.status === 'checked_in') {
        filteredBase.whereNotNull('bs.checked_in_at');
      } else if (input.query.status === 'not_checked_in') {
        filteredBase.whereNull('bs.checked_in_at');
      }

      if (input.query.q !== undefined) {
        const pattern = `%${escapeLikePattern(input.query.q)}%`;
        filteredBase.where((qb) => {
          qb.whereRaw("COALESCE(bs.ticket_qr_code, '') ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("b.booking_code ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("bs.seat_code_snapshot ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("b.customer_name ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("b.customer_email ILIKE ? ESCAPE '\\'", [pattern])
            .orWhereRaw("b.customer_phone ILIKE ? ESCAPE '\\'", [pattern]);
        });
      }

      const hasFilters = input.query.status !== undefined || input.query.q !== undefined;
      const offset = (input.query.page - 1) * input.query.pageSize;

      const [summaryRow, countRow, attendeeRows] = await Promise.all([
        buildConfirmedAttendeesBase()
          .select<ShowtimeAttendeesSummaryRow>(
            db.raw('COUNT(*)::int AS total_valid_tickets'),
            db.raw('COUNT(bs.checked_in_at)::int AS checked_in_count'),
          )
          .first(),
        hasFilters
          ? filteredBase.clone().count<{ count: string | number }>('* as count').first()
          : Promise.resolve(undefined),
        filteredBase
          .clone()
          .leftJoin('seats as s', 's.id', 'bs.seat_id')
          .leftJoin('users as u', 'u.id', 'bs.checked_in_by')
          .select<ShowtimeAttendeeRow[]>(
            'bs.id as booking_seat_id',
            'b.id as booking_id',
            'b.booking_code',
            'bs.seat_id',
            'bs.seat_code_snapshot',
            'bs.seat_type_snapshot',
            'bs.ticket_qr_code',
            'b.customer_name',
            'b.customer_email',
            'b.customer_phone',
            'bs.checked_in_at',
            'bs.checked_in_by',
            'u.full_name as checked_in_by_name',
            'b.confirmed_at as booking_confirmed_at',
          )
          .orderByRaw('s.grid_row ASC NULLS LAST')
          .orderByRaw('s.grid_col ASC NULLS LAST')
          .orderBy('bs.seat_code_snapshot', 'asc')
          .orderBy('bs.id', 'asc')
          .limit(input.query.pageSize)
          .offset(offset),
      ]);

      const totalValidTickets = Number(summaryRow?.total_valid_tickets ?? 0);
      const checkedInCount = Number(summaryRow?.checked_in_count ?? 0);
      const notCheckedInCount = Math.max(0, totalValidTickets - checkedInCount);
      const totalItems = hasFilters ? Number(countRow?.count ?? 0) : totalValidTickets;

      return {
        showtimeId: showtime.id,
        cinemaId: showtime.cinema_id,
        summary: {
          totalValidTickets,
          checkedInCount,
          notCheckedInCount,
        },
        data: attendeeRows.map(mapShowtimeAttendeeRow),
        pagination: buildPaginationMeta(input.query.page, input.query.pageSize, totalItems),
      };
    },

    async holdSeats(input) {
      const normalizedIp = normalizeClientIp(input.ipAddress);

      return db.transaction(async (trx) => {
        const currentNow = now();
        const nowIso = currentNow.toISOString();

        // Lock showtime row so concurrent holds serialize orphan-seat & status checks cleanly.
        const showtime = await trx<ShowtimeRow>('showtimes')
          .select('id', 'cinema_id', 'screen_id', 'format', 'starts_at', 'ends_at', 'status')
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

        const holdToken = input.holdToken ?? randomUUID();

        if (input.holdToken) {
          const existingOwnedHold = await trx<{ user_id: string | null }>('seat_holds')
            .select('user_id')
            .where('showtime_id', input.showtimeId)
            .andWhere('hold_token', input.holdToken)
            .andWhere('expires_at', '>', nowIso)
            .whereNotNull('user_id')
            .first();
          if (
            existingOwnedHold &&
            existingOwnedHold.user_id !== null &&
            existingOwnedHold.user_id !== input.userId
          ) {
            throw new AppError(
              409,
              'SEAT_HOLD_OWNERSHIP_MISMATCH',
              'Seat hold belongs to another account',
            );
          }
        }
        const seatRows = await queryScreenSeatsWithOccupancy(
          trx,
          input.showtimeId,
          showtime.screen_id,
          nowIso,
        );

        const seatMap = new Map(seatRows.map((row) => [row.seat_id, row]));
        for (const requestedSeatId of input.seatIds) {
          if (!seatMap.has(requestedSeatId)) {
            throw new AppError(
              400,
              'INVALID_SEAT_SELECTION',
              'One or more selected seats do not belong to this screen or are inactive',
            );
          }
        }

        const conflictingCodes: string[] = [];
        for (const requestedSeatId of input.seatIds) {
          const seat = seatMap.get(requestedSeatId)!;
          const heldByOther =
            seat.active_hold_token !== null && seat.active_hold_token !== holdToken;
          if (seat.active_booking_seat_id !== null || heldByOther) {
            conflictingCodes.push(seat.seat_code);
          }
        }
        if (conflictingCodes.length > 0) {
          throw new AppError(
            409,
            'SEAT_ALREADY_HELD',
            `One or more selected seats are already held or booked (${conflictingCodes.join(', ')})`,
          );
        }

        const layoutNodes: SeatLayoutNode[] = seatRows.map((row) => ({
          seatId: row.seat_id,
          rowLabel: row.row_label,
          seatCode: row.seat_code,
          gridRow: Number(row.grid_row),
          gridCol: Number(row.grid_col),
          seatType: row.seat_type,
          pairGroupCode: row.pair_group_code,
          isOccupiedByOther: Boolean(
            row.active_booking_seat_id !== null ||
            (row.active_hold_token !== null && row.active_hold_token !== holdToken),
          ),
        }));

        const violation = validateSeatSelection(layoutNodes, input.seatIds);
        if (violation) {
          throw new AppError(422, violation.code, violation.message, violation.details);
        }

        // Anti-ghost-holding caps across other active holds held by the same user or IP.
        // Exclude only the current showtime+holdToken session being replaced so reusing
        // a holdToken across different showtimes cannot bypass global per-user/IP caps.
        if (input.userId) {
          const userHoldRow = await trx('seat_holds')
            .where('user_id', input.userId)
            .andWhere('expires_at', '>', nowIso)
            .andWhereNot((qb) => {
              qb.where('showtime_id', input.showtimeId).andWhere('hold_token', holdToken);
            })
            .count<{ count: string | number }>('* as count')
            .first();
          const activeOtherForUser = Number(userHoldRow?.count ?? 0);
          if (activeOtherForUser + input.seatIds.length > policy.maxActiveSeatsPerUser) {
            throw new AppError(
              429,
              'SEAT_HOLD_LIMIT_EXCEEDED',
              'Active seat hold limit exceeded for this account',
            );
          }

          const userPendingBookingSeatRow = await trx('booking_seats as bs')
            .join('bookings as b', function joinPendingBookingForCap() {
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
          const activePendingSeatsForUser = Number(userPendingBookingSeatRow?.count ?? 0);
          if (
            activeOtherForUser + activePendingSeatsForUser + input.seatIds.length >
            policy.maxActiveSeatsPerUser
          ) {
            throw new AppError(
              429,
              'SEAT_HOLD_LIMIT_EXCEEDED',
              'Active seat hold limit exceeded for this account',
            );
          }
        } else if (normalizedIp) {
          const ipHoldRow = await trx('seat_holds')
            .where('ip_address', normalizedIp)
            .andWhere('expires_at', '>', nowIso)
            .andWhereNot((qb) => {
              qb.where('showtime_id', input.showtimeId).andWhere('hold_token', holdToken);
            })
            .count<{ count: string | number }>('* as count')
            .first();
          const activeOtherForIp = Number(ipHoldRow?.count ?? 0);
          if (activeOtherForIp + input.seatIds.length > policy.maxActiveSeatsPerIp) {
            throw new AppError(
              429,
              'SEAT_HOLD_LIMIT_EXCEEDED',
              'Active seat hold limit exceeded for this network',
            );
          }
        }

        // Preserve existing unexpired hold deadline when updating seat selection within the same holdToken.
        const existingSessionHold = await trx<{ expires_at: Date | string }>('seat_holds')
          .select('expires_at')
          .where('showtime_id', input.showtimeId)
          .andWhere('hold_token', holdToken)
          .andWhere('expires_at', '>', nowIso)
          .orderBy('expires_at', 'asc')
          .first();

        const expiresAt = existingSessionHold
          ? new Date(existingSessionHold.expires_at)
          : new Date(currentNow.getTime() + policy.holdTtlSeconds * 1000);
        const expiresAtIso = expiresAt.toISOString();

        const sortedSeatIds = [...input.seatIds].sort();

        // Release any seats previously held by this holdToken that were deselected.
        await trx('seat_holds')
          .where('showtime_id', input.showtimeId)
          .andWhere('hold_token', holdToken)
          .whereNotIn('seat_id', sortedSeatIds)
          .del();

        try {
          const rowsToInsert = sortedSeatIds.map((seatId) => ({
            showtime_id: input.showtimeId,
            seat_id: seatId,
            hold_token: holdToken,
            user_id: input.userId ?? null,
            ip_address: normalizedIp,
            expires_at: expiresAtIso,
          }));

          const upsertResult = await trx.raw<{ rows: Array<{ seat_id: string }> }>(
            `
              INSERT INTO seat_holds (showtime_id, seat_id, hold_token, user_id, ip_address, expires_at)
              SELECT
                r.showtime_id,
                r.seat_id,
                r.hold_token,
                r.user_id,
                r.ip_address,
                r.expires_at
              FROM jsonb_to_recordset(?::jsonb) AS r(
                showtime_id uuid,
                seat_id uuid,
                hold_token uuid,
                user_id uuid,
                ip_address inet,
                expires_at timestamptz
              )
              ON CONFLICT (showtime_id, seat_id) DO UPDATE
                SET hold_token = EXCLUDED.hold_token,
                    user_id = EXCLUDED.user_id,
                    ip_address = EXCLUDED.ip_address,
                    expires_at = EXCLUDED.expires_at,
                    created_at = NOW()
                WHERE seat_holds.expires_at <= ?
                   OR seat_holds.hold_token = EXCLUDED.hold_token
              RETURNING seat_id
            `,
            [JSON.stringify(rowsToInsert), nowIso],
          );

          if (upsertResult.rows.length !== sortedSeatIds.length) {
            throw new AppError(
              409,
              'SEAT_ALREADY_HELD',
              'One or more selected seats are already held or booked',
            );
          }
        } catch (err) {
          if (getPgErrorCode(err) === '23505') {
            throw new AppError(
              409,
              'SEAT_ALREADY_HELD',
              'One or more selected seats are already held or booked',
            );
          }
          throw err;
        }

        return {
          holdToken,
          showtimeId: input.showtimeId,
          seatIds: [...input.seatIds],
          expiresAt: expiresAtIso,
        };
      });
    },

    async releaseSeatHolds(holdToken, userId) {
      const nowIso = now().toISOString();
      return db.transaction(async (trx): Promise<number> => {
        const existingOwnedHold = await trx<{ user_id: string | null }>('seat_holds')
          .select('user_id')
          .where('hold_token', holdToken)
          .andWhere('expires_at', '>', nowIso)
          .whereNotNull('user_id')
          .first();
        if (
          existingOwnedHold &&
          existingOwnedHold.user_id !== null &&
          existingOwnedHold.user_id !== userId
        ) {
          throw new AppError(
            409,
            'SEAT_HOLD_OWNERSHIP_MISMATCH',
            'Seat hold belongs to another account',
          );
        }

        const deleted = await trx('seat_holds').where('hold_token', holdToken).del();
        return deleted;
      });
    },

    async getShowtimeCinemaId(showtimeId) {
      const row = await db<{ cinema_id: string }>('showtimes')
        .select('cinema_id')
        .where('id', showtimeId)
        .first();
      return row?.cinema_id ?? null;
    },

    async createShowtime(input) {
      const [movie, cinema, screen] = await Promise.all([
        db<{ id: string }>('movies').select('id').where('id', input.movieId).first(),
        db<CinemaLookupRow>('cinemas')
          .select('id', 'is_active')
          .where('id', input.cinemaId)
          .first(),
        db<ScreenLookupRow>('screens')
          .select('id', 'cinema_id', 'supported_formats', 'is_active')
          .where('id', input.screenId)
          .first(),
      ]);

      if (!movie) {
        throw new AppError(404, 'MOVIE_NOT_FOUND', 'Movie not found');
      }
      if (!cinema) {
        throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found');
      }
      if (!cinema.is_active) {
        throw new AppError(400, 'CINEMA_INACTIVE', 'Cannot schedule showtime for inactive cinema');
      }
      if (!screen) {
        throw new AppError(404, 'SCREEN_NOT_FOUND', 'Screen not found');
      }
      if (screen.cinema_id !== input.cinemaId) {
        throw new AppError(
          400,
          'SCREEN_CINEMA_MISMATCH',
          'Screen does not belong to the specified cinema',
        );
      }
      if (!screen.is_active) {
        throw new AppError(400, 'SCREEN_INACTIVE', 'Cannot schedule showtime in inactive screen');
      }
      if (!screen.supported_formats.includes(input.format)) {
        throw new AppError(
          400,
          'UNSUPPORTED_SCREEN_FORMAT',
          `Screen does not support ${input.format} format`,
        );
      }

      const overlapping = await db<{ id: string }>('showtimes')
        .select('id')
        .where('screen_id', input.screenId)
        .andWhereNot('status', 'cancelled')
        .andWhere('starts_at', '<', input.endsAt)
        .andWhere('ends_at', '>', input.startsAt)
        .first();

      if (overlapping) {
        throw new AppError(
          409,
          'SHOWTIME_OVERLAP',
          'Showtime overlaps an existing screening on this screen',
        );
      }

      try {
        const [inserted] = await db<ShowtimeRow>('showtimes')
          .insert({
            movie_id: input.movieId,
            cinema_id: input.cinemaId,
            screen_id: input.screenId,
            format: input.format,
            starts_at: input.startsAt,
            ends_at: input.endsAt,
            status: 'draft',
            created_by: input.createdBy,
          })
          .returning('*');

        if (!inserted) {
          throw new Error('Insert showtime did not return a row');
        }

        return mapShowtimeRow(inserted);
      } catch (err) {
        if (getPgErrorCode(err) === '23P01') {
          throw new AppError(
            409,
            'SHOWTIME_OVERLAP',
            'Showtime overlaps an existing screening on this screen',
          );
        }
        throw err;
      }
    },

    async updateShowtimeStatus(showtimeId, status) {
      return db.transaction(async (trx) => {
        const existing = await trx<ShowtimeRow>('showtimes')
          .select('*')
          .where('id', showtimeId)
          .forUpdate()
          .first();

        if (!existing) {
          throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
        }

        assertValidShowtimeStatusTransition(existing.status, status);

        const [updated] = await trx<ShowtimeRow>('showtimes')
          .where('id', showtimeId)
          .update({
            status,
            updated_at: trx.fn.now(),
          })
          .returning('*');

        if (!updated) {
          throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Showtime not found');
        }

        if (status === 'cancelled') {
          await trx('seat_holds').where('showtime_id', showtimeId).del();
        }

        return mapShowtimeRow(updated);
      });
    },
  };
}
