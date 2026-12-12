import type {
  Cinema,
  CreateCinemaRequest,
  CreateScreenRequest,
  ReplaceScreenSeatsRequest,
  Screen,
  ScreenFormat,
  Seat,
  SeatInput,
  SeatType,
  UpdateCinemaRequest,
  ValidationIssue,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import { AppError } from '../lib/errors.js';
import { toIsoDateTime } from '../lib/sql.js';

const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';

function isPgErrorCode(err: unknown, code: string): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === code
  );
}

interface CinemaRow {
  id: string;
  name: string;
  slug: string;
  address: string;
  city: string;
  phone: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ScreenRow {
  id: string;
  cinema_id: string;
  name: string;
  supported_formats: ScreenFormat[];
  row_count: number;
  col_count: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ScreenBoundsRow {
  id: string;
  row_count: number;
  col_count: number;
}

interface SeatRow {
  id: string;
  screen_id: string;
  row_label: string;
  seat_number: number;
  seat_code: string;
  grid_row: number;
  grid_col: number;
  seat_type: SeatType;
  pair_group_code: string | null;
  is_active: boolean;
}

export interface AdminCatalogRepository {
  createCinema(input: CreateCinemaRequest): Promise<Cinema>;
  updateCinema(cinemaId: string, input: UpdateCinemaRequest): Promise<Cinema | null>;
  createCinemaScreen(cinemaId: string, input: CreateScreenRequest): Promise<Screen | null>;
  replaceScreenSeats(screenId: string, input: ReplaceScreenSeatsRequest): Promise<Seat[] | null>;
}

const CINEMA_COLUMNS = [
  'id',
  'name',
  'slug',
  'address',
  'city',
  'phone',
  'is_active',
  'created_at',
  'updated_at',
] as const;

const SCREEN_COLUMNS = [
  'id',
  'cinema_id',
  'name',
  'supported_formats',
  'row_count',
  'col_count',
  'is_active',
  'created_at',
  'updated_at',
] as const;

const SEAT_COLUMNS = [
  'id',
  'screen_id',
  'row_label',
  'seat_number',
  'seat_code',
  'grid_row',
  'grid_col',
  'seat_type',
  'pair_group_code',
  'is_active',
] as const;

function mapCinemaRow(row: CinemaRow): Cinema {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    address: row.address,
    city: row.city,
    phone: row.phone,
    isActive: Boolean(row.is_active),
    createdAt: toIsoDateTime(row.created_at),
    updatedAt: toIsoDateTime(row.updated_at),
  };
}

function mapScreenRow(row: ScreenRow): Screen {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    name: row.name,
    supportedFormats: Array.isArray(row.supported_formats) ? [...row.supported_formats] : [],
    rowCount: Number(row.row_count),
    colCount: Number(row.col_count),
    isActive: Boolean(row.is_active),
    createdAt: toIsoDateTime(row.created_at),
    updatedAt: toIsoDateTime(row.updated_at),
  };
}

function mapSeatRow(row: SeatRow): Seat {
  return {
    id: row.id,
    screenId: row.screen_id,
    rowLabel: row.row_label,
    seatNumber: Number(row.seat_number),
    seatCode: row.seat_code,
    gridRow: Number(row.grid_row),
    gridCol: Number(row.grid_col),
    seatType: row.seat_type,
    pairGroupCode: row.pair_group_code,
    isActive: Boolean(row.is_active),
  };
}

function validateSeatLayout(
  seats: SeatInput[],
  rowCount: number,
  colCount: number,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const coupleGroups = new Map<string, Array<{ index: number; seat: SeatInput }>>();

  seats.forEach((seat, index) => {
    if (seat.gridRow >= rowCount) {
      issues.push({
        path: `seats.${index}.gridRow`,
        message: `gridRow must be less than screen rowCount (${rowCount})`,
      });
    }
    if (seat.gridCol >= colCount) {
      issues.push({
        path: `seats.${index}.gridCol`,
        message: `gridCol must be less than screen colCount (${colCount})`,
      });
    }

    const pairGroupCode = seat.pairGroupCode ?? null;
    if (seat.seatType !== 'couple') {
      if (pairGroupCode !== null) {
        issues.push({
          path: `seats.${index}.pairGroupCode`,
          message: 'Only couple seats may specify pairGroupCode',
        });
      }
      return;
    }

    if (pairGroupCode === null) {
      issues.push({
        path: `seats.${index}.pairGroupCode`,
        message: 'Couple seats must specify pairGroupCode',
      });
      return;
    }

    const group = coupleGroups.get(pairGroupCode) ?? [];
    group.push({ index, seat });
    coupleGroups.set(pairGroupCode, group);
  });

  for (const [pairGroupCode, group] of coupleGroups.entries()) {
    const first = group[0];
    if (!first) {
      continue;
    }

    if (group.length !== 2) {
      issues.push({
        path: `seats.${first.index}.pairGroupCode`,
        message: `Couple pairGroupCode "${pairGroupCode}" must contain exactly 2 seats`,
      });
      continue;
    }

    const second = group[1];
    if (!second) {
      continue;
    }

    const sameRow = first.seat.gridRow === second.seat.gridRow;
    const adjacentCols = Math.abs(first.seat.gridCol - second.seat.gridCol) === 1;
    if (!sameRow || !adjacentCols) {
      issues.push({
        path: `seats.${second.index}.pairGroupCode`,
        message: `Couple seats in pairGroupCode "${pairGroupCode}" must be adjacent on the same row`,
      });
    }
  }

  return issues;
}

/**
 * Create a Knex-backed repository for admin catalog setup CRUD operations.
 */
export function createKnexAdminCatalogRepository(db: Knex): AdminCatalogRepository {
  return {
    async createCinema(input) {
      try {
        const rows = await db<CinemaRow>('cinemas')
          .insert({
            name: input.name,
            slug: input.slug,
            address: input.address,
            city: input.city,
            phone: input.phone ?? null,
            is_active: input.isActive,
          })
          .returning([...CINEMA_COLUMNS]);

        const row = rows[0];
        if (!row) {
          throw new Error('Failed to create cinema record');
        }
        return mapCinemaRow(row);
      } catch (err) {
        if (isPgErrorCode(err, PG_UNIQUE_VIOLATION)) {
          throw new AppError(409, 'CINEMA_SLUG_CONFLICT', 'A cinema with this slug already exists');
        }
        throw err;
      }
    },

    async updateCinema(cinemaId, input) {
      const updatePayload: Record<string, unknown> = {
        updated_at: db.fn.now(),
      };
      if (input.name !== undefined) {
        updatePayload.name = input.name;
      }
      if (input.slug !== undefined) {
        updatePayload.slug = input.slug;
      }
      if (input.address !== undefined) {
        updatePayload.address = input.address;
      }
      if (input.city !== undefined) {
        updatePayload.city = input.city;
      }
      if (input.phone !== undefined) {
        updatePayload.phone = input.phone;
      }
      if (input.isActive !== undefined) {
        updatePayload.is_active = input.isActive;
      }

      try {
        const rows = await db<CinemaRow>('cinemas')
          .where({ id: cinemaId })
          .update(updatePayload)
          .returning([...CINEMA_COLUMNS]);

        const row = rows[0];
        return row ? mapCinemaRow(row) : null;
      } catch (err) {
        if (isPgErrorCode(err, PG_UNIQUE_VIOLATION)) {
          throw new AppError(409, 'CINEMA_SLUG_CONFLICT', 'A cinema with this slug already exists');
        }
        throw err;
      }
    },

    async createCinemaScreen(cinemaId, input) {
      const cinema = await db<{ id: string }>('cinemas')
        .select('id')
        .where({ id: cinemaId })
        .first();
      if (!cinema) {
        return null;
      }

      try {
        const rows = await db<ScreenRow>('screens')
          .insert({
            cinema_id: cinemaId,
            name: input.name,
            supported_formats: input.supportedFormats,
            row_count: input.rowCount,
            col_count: input.colCount,
            is_active: input.isActive,
          })
          .returning([...SCREEN_COLUMNS]);

        const row = rows[0];
        if (!row) {
          throw new Error('Failed to create screen record');
        }
        return mapScreenRow(row);
      } catch (err) {
        if (isPgErrorCode(err, PG_UNIQUE_VIOLATION)) {
          throw new AppError(
            409,
            'SCREEN_NAME_CONFLICT',
            'A screen with this name already exists in this cinema',
          );
        }
        if (isPgErrorCode(err, PG_FOREIGN_KEY_VIOLATION)) {
          return null;
        }
        throw err;
      }
    },

    async replaceScreenSeats(screenId, input) {
      return db.transaction(async (trx) => {
        const screen = await trx<ScreenBoundsRow>('screens')
          .select('id', 'row_count', 'col_count')
          .where({ id: screenId })
          .forUpdate()
          .first();

        if (!screen) {
          return null;
        }

        const issues = validateSeatLayout(
          input.seats,
          Number(screen.row_count),
          Number(screen.col_count),
        );
        if (issues.length > 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid screen seat layout', issues);
        }

        try {
          await trx('seats').where({ screen_id: screenId }).del();
        } catch (err) {
          if (isPgErrorCode(err, PG_FOREIGN_KEY_VIOLATION)) {
            throw new AppError(
              409,
              'SCREEN_SEATS_IN_USE',
              'Cannot replace seats that are already referenced by bookings',
            );
          }
          throw err;
        }

        const insertRows = input.seats.map((seat) => ({
          screen_id: screenId,
          row_label: seat.rowLabel,
          seat_number: seat.seatNumber,
          seat_code: seat.seatCode,
          grid_row: seat.gridRow,
          grid_col: seat.gridCol,
          seat_type: seat.seatType,
          pair_group_code: seat.pairGroupCode ?? null,
          is_active: seat.isActive,
        }));

        const rows = await trx<SeatRow>('seats')
          .insert(insertRows)
          .returning([...SEAT_COLUMNS]);

        return rows.map(mapSeatRow).sort((a, b) => a.gridRow - b.gridRow || a.gridCol - b.gridCol);
      });
    },
  };
}
