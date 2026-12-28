import type {
  AgeRating,
  Cinema,
  ConcessionItem,
  CreateCinemaRequest,
  CreateConcessionItemRequest,
  CreateGenreRequest,
  CreateMovieRequest,
  CreatePricingRuleRequest,
  CreateScreenRequest,
  Genre,
  Movie,
  MovieStatus,
  PricingRule,
  ReplaceScreenSeatsRequest,
  Screen,
  ScreenFormat,
  ScreenSeatsResponse,
  Seat,
  SeatInput,
  SeatType,
  UpdateCinemaRequest,
  UpdateMovieRequest,
  ValidationIssue,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import { AppError } from '../lib/errors.js';
import { toIsoDate, toIsoDateTime, toNullableIsoDate } from '../lib/sql.js';
import { mapPricingRuleRow, type PricingRuleRow } from './pricing-context.js';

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
  name: string;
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

interface GenreRow {
  id: string;
  name: string;
  slug: string;
}

interface MovieRow {
  id: string;
  title: string;
  slug: string;
  synopsis: string | null;
  duration_minutes: number;
  release_date: Date | string;
  end_date: Date | string | null;
  age_rating: AgeRating;
  language: string;
  subtitle: string | null;
  director: string | null;
  cast_members: string | null;
  poster_url: string | null;
  trailer_url: string | null;
  status: MovieStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ConcessionRow {
  id: string;
  cinema_id: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  price_vnd: number;
  is_active: boolean;
}

export interface AdminCatalogRepository {
  createCinema(input: CreateCinemaRequest): Promise<Cinema>;
  updateCinema(cinemaId: string, input: UpdateCinemaRequest): Promise<Cinema | null>;
  createCinemaScreen(cinemaId: string, input: CreateScreenRequest): Promise<Screen | null>;
  getScreenSeats(screenId: string): Promise<ScreenSeatsResponse | null>;
  replaceScreenSeats(screenId: string, input: ReplaceScreenSeatsRequest): Promise<Seat[] | null>;
  createGenre(input: CreateGenreRequest): Promise<Genre>;
  createMovie(input: CreateMovieRequest): Promise<Movie>;
  updateMovie(movieId: string, input: UpdateMovieRequest): Promise<Movie | null>;
  createPricingRule(input: CreatePricingRuleRequest): Promise<PricingRule | null>;
  createConcessionItem(input: CreateConcessionItemRequest): Promise<ConcessionItem | null>;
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

const GENRE_COLUMNS = ['id', 'name', 'slug'] as const;

const MOVIE_COLUMNS = [
  'id',
  'title',
  'slug',
  'synopsis',
  'duration_minutes',
  'release_date',
  'end_date',
  'age_rating',
  'language',
  'subtitle',
  'director',
  'cast_members',
  'poster_url',
  'trailer_url',
  'status',
  'created_at',
  'updated_at',
] as const;

const PRICING_RULE_COLUMNS = [
  'id',
  'name',
  'cinema_id',
  'format',
  'seat_type',
  'day_type',
  'time_slot',
  'price_vnd',
  'effective_from',
  'effective_to',
  'priority',
  'is_active',
  'created_at',
  'updated_at',
] as const;

const CONCESSION_COLUMNS = [
  'id',
  'cinema_id',
  'name',
  'description',
  'image_url',
  'price_vnd',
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

function mapGenreRow(row: GenreRow): Genre {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
  };
}

function mapMovieRow(row: MovieRow, genres: Genre[]): Movie {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    synopsis: row.synopsis,
    durationMinutes: Number(row.duration_minutes),
    releaseDate: toIsoDate(row.release_date),
    endDate: toNullableIsoDate(row.end_date),
    ageRating: row.age_rating,
    language: row.language,
    subtitle: row.subtitle,
    director: row.director,
    castMembers: row.cast_members,
    posterUrl: row.poster_url,
    trailerUrl: row.trailer_url,
    status: row.status,
    genres,
    createdAt: toIsoDateTime(row.created_at),
    updatedAt: toIsoDateTime(row.updated_at),
  };
}

function mapConcessionRow(row: ConcessionRow): ConcessionItem {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    name: row.name,
    description: row.description,
    imageUrl: row.image_url,
    priceVnd: Number(row.price_vnd),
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

async function ensureCinemaExists(db: Knex, cinemaId: string): Promise<boolean> {
  const cinema = await db<{ id: string }>('cinemas').select('id').where({ id: cinemaId }).first();
  return cinema !== undefined;
}

async function fetchVerifiedGenres(trx: Knex.Transaction, genreIds: string[]): Promise<Genre[]> {
  const rows = await trx<GenreRow>('genres')
    .select(...GENRE_COLUMNS)
    .whereIn('id', genreIds)
    .orderBy('name', 'asc');

  const foundIds = new Set(rows.map((row) => row.id));
  const missingIssues: ValidationIssue[] = genreIds
    .filter((id) => !foundIds.has(id))
    .map((id) => ({
      path: 'genreIds',
      message: `Genre not found: ${id}`,
    }));

  if (missingIssues.length > 0) {
    throw new AppError(
      400,
      'INVALID_GENRE_IDS',
      'One or more genreIds do not exist',
      missingIssues,
    );
  }

  return rows.map(mapGenreRow);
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
      if (!(await ensureCinemaExists(db, cinemaId))) {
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

    async getScreenSeats(screenId) {
      const screen = await db<ScreenBoundsRow>('screens')
        .select('id', 'name', 'row_count', 'col_count')
        .where({ id: screenId })
        .first();

      if (!screen) {
        return null;
      }

      const rows = await db<SeatRow>('seats')
        .select(...SEAT_COLUMNS)
        .where({ screen_id: screenId })
        .orderBy('grid_row', 'asc')
        .orderBy('grid_col', 'asc')
        .orderBy('id', 'asc');

      return {
        screenId: screen.id,
        name: screen.name,
        rowCount: Number(screen.row_count),
        colCount: Number(screen.col_count),
        data: rows.map(mapSeatRow),
      };
    },

    async replaceScreenSeats(screenId, input) {
      return db.transaction(async (trx) => {
        const screen = await trx<ScreenBoundsRow>('screens')
          .select('id', 'name', 'row_count', 'col_count')
          .where({ id: screenId })
          .forUpdate()
          .first();

        if (!screen) {
          return null;
        }

        const effectiveRowCount = input.rowCount ?? Number(screen.row_count);
        if (input.rowCount !== undefined) {
          await trx('screens')
            .where({ id: screenId })
            .update({ row_count: input.rowCount, updated_at: trx.fn.now() });
        }

        const issues = validateSeatLayout(input.seats, effectiveRowCount, Number(screen.col_count));
        if (issues.length > 0) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid screen seat layout', issues);
        }

        // Lock showtimes for this screen in deterministic order to serialize with holdSeats/createPendingBooking.
        await trx('showtimes')
          .select('id')
          .where({ screen_id: screenId })
          .orderBy('id', 'asc')
          .forUpdate();

        const nowIso = new Date().toISOString();
        const activeSeatHold = await trx('seat_holds as sh')
          .join('seats as s', 's.id', 'sh.seat_id')
          .select('sh.id')
          .where('s.screen_id', screenId)
          .andWhere('sh.expires_at', '>', nowIso)
          .first();

        if (activeSeatHold) {
          throw new AppError(
            409,
            'SCREEN_SEATS_IN_USE',
            'Cannot replace seats while customers have active seat holds on this screen',
          );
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

    async createGenre(input) {
      try {
        const rows = await db<GenreRow>('genres')
          .insert({
            name: input.name,
            slug: input.slug,
          })
          .returning([...GENRE_COLUMNS]);

        const row = rows[0];
        if (!row) {
          throw new Error('Failed to create genre record');
        }
        return mapGenreRow(row);
      } catch (err) {
        if (isPgErrorCode(err, PG_UNIQUE_VIOLATION)) {
          throw new AppError(
            409,
            'GENRE_CONFLICT',
            'A genre with this name or slug already exists',
          );
        }
        throw err;
      }
    },

    async createMovie(input) {
      const uniqueGenreIds = [...new Set(input.genreIds)];

      return db.transaction(async (trx) => {
        const genres = await fetchVerifiedGenres(trx, uniqueGenreIds);

        let movieRow: MovieRow | undefined;
        try {
          const rows = await trx<MovieRow>('movies')
            .insert({
              title: input.title,
              slug: input.slug,
              synopsis: input.synopsis ?? null,
              duration_minutes: input.durationMinutes,
              release_date: input.releaseDate,
              end_date: input.endDate ?? null,
              age_rating: input.ageRating,
              language: input.language,
              subtitle: input.subtitle ?? null,
              director: input.director ?? null,
              cast_members: input.castMembers ?? null,
              poster_url: input.posterUrl ?? null,
              trailer_url: input.trailerUrl ?? null,
              status: input.status,
            })
            .returning([...MOVIE_COLUMNS]);
          movieRow = rows[0];
        } catch (err) {
          if (isPgErrorCode(err, PG_UNIQUE_VIOLATION)) {
            throw new AppError(409, 'MOVIE_SLUG_CONFLICT', 'A movie with this slug already exists');
          }
          throw err;
        }

        if (!movieRow) {
          throw new Error('Failed to create movie record');
        }

        await trx('movie_genres').insert(
          uniqueGenreIds.map((genreId) => ({
            movie_id: movieRow.id,
            genre_id: genreId,
          })),
        );

        return mapMovieRow(movieRow, genres);
      });
    },

    async updateMovie(movieId, input) {
      return db.transaction(async (trx) => {
        const existing = await trx<MovieRow>('movies')
          .select(...MOVIE_COLUMNS)
          .where({ id: movieId })
          .forUpdate()
          .first();

        if (!existing) {
          return null;
        }

        const effectiveReleaseDate = input.releaseDate ?? toIsoDate(existing.release_date);
        const effectiveEndDate =
          input.endDate !== undefined ? input.endDate : toNullableIsoDate(existing.end_date);
        if (effectiveEndDate !== null && effectiveEndDate < effectiveReleaseDate) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid movie update payload', [
            { path: 'endDate', message: 'endDate must be on or after releaseDate' },
          ]);
        }

        const uniqueGenreIds = input.genreIds ? [...new Set(input.genreIds)] : undefined;
        const verifiedGenres = uniqueGenreIds
          ? await fetchVerifiedGenres(trx, uniqueGenreIds)
          : undefined;

        const updatePayload: Record<string, unknown> = {
          updated_at: trx.fn.now(),
        };
        if (input.title !== undefined) {
          updatePayload.title = input.title;
        }
        if (input.slug !== undefined) {
          updatePayload.slug = input.slug;
        }
        if (input.synopsis !== undefined) {
          updatePayload.synopsis = input.synopsis;
        }
        if (input.durationMinutes !== undefined) {
          updatePayload.duration_minutes = input.durationMinutes;
        }
        if (input.releaseDate !== undefined) {
          updatePayload.release_date = input.releaseDate;
        }
        if (input.endDate !== undefined) {
          updatePayload.end_date = input.endDate;
        }
        if (input.ageRating !== undefined) {
          updatePayload.age_rating = input.ageRating;
        }
        if (input.language !== undefined) {
          updatePayload.language = input.language;
        }
        if (input.subtitle !== undefined) {
          updatePayload.subtitle = input.subtitle;
        }
        if (input.director !== undefined) {
          updatePayload.director = input.director;
        }
        if (input.castMembers !== undefined) {
          updatePayload.cast_members = input.castMembers;
        }
        if (input.posterUrl !== undefined) {
          updatePayload.poster_url = input.posterUrl;
        }
        if (input.trailerUrl !== undefined) {
          updatePayload.trailer_url = input.trailerUrl;
        }
        if (input.status !== undefined) {
          updatePayload.status = input.status;
        }

        let updatedRow: MovieRow | undefined;
        try {
          const rows = await trx<MovieRow>('movies')
            .where({ id: movieId })
            .update(updatePayload)
            .returning([...MOVIE_COLUMNS]);
          updatedRow = rows[0];
        } catch (err) {
          if (isPgErrorCode(err, PG_UNIQUE_VIOLATION)) {
            throw new AppError(409, 'MOVIE_SLUG_CONFLICT', 'A movie with this slug already exists');
          }
          throw err;
        }

        if (!updatedRow) {
          return null;
        }

        if (uniqueGenreIds && verifiedGenres) {
          await trx('movie_genres').where({ movie_id: movieId }).del();
          await trx('movie_genres').insert(
            uniqueGenreIds.map((genreId) => ({
              movie_id: movieId,
              genre_id: genreId,
            })),
          );
          return mapMovieRow(updatedRow, verifiedGenres);
        }

        const existingGenreRows = await trx<GenreRow>('movie_genres as mg')
          .join('genres as g', 'g.id', 'mg.genre_id')
          .select('g.id', 'g.name', 'g.slug')
          .where('mg.movie_id', movieId)
          .orderBy('g.name', 'asc');

        return mapMovieRow(updatedRow, existingGenreRows.map(mapGenreRow));
      });
    },

    async createPricingRule(input) {
      if (input.cinemaId !== null && !(await ensureCinemaExists(db, input.cinemaId))) {
        return null;
      }

      try {
        const rows = await db<PricingRuleRow>('pricing_rules')
          .insert({
            name: input.name,
            cinema_id: input.cinemaId,
            format: input.format,
            seat_type: input.seatType,
            day_type: input.dayType,
            time_slot: input.timeSlot,
            price_vnd: input.priceVnd,
            effective_from: input.effectiveFrom,
            effective_to: input.effectiveTo,
            priority: input.priority,
            is_active: input.isActive,
          })
          .returning([...PRICING_RULE_COLUMNS]);

        const row = rows[0];
        if (!row) {
          throw new Error('Failed to create pricing rule record');
        }
        return mapPricingRuleRow(row);
      } catch (err) {
        if (isPgErrorCode(err, PG_FOREIGN_KEY_VIOLATION)) {
          return null;
        }
        throw err;
      }
    },

    async createConcessionItem(input) {
      if (input.cinemaId !== null && !(await ensureCinemaExists(db, input.cinemaId))) {
        return null;
      }

      try {
        const rows = await db<ConcessionRow>('concession_items')
          .insert({
            cinema_id: input.cinemaId,
            name: input.name,
            description: input.description ?? null,
            image_url: input.imageUrl ?? null,
            price_vnd: input.priceVnd,
            is_active: input.isActive,
          })
          .returning([...CONCESSION_COLUMNS]);

        const row = rows[0];
        if (!row) {
          throw new Error('Failed to create concession item record');
        }
        return mapConcessionRow(row);
      } catch (err) {
        if (isPgErrorCode(err, PG_FOREIGN_KEY_VIOLATION)) {
          return null;
        }
        throw err;
      }
    },
  };
}
