import type {
  Cinema,
  CinemaListQuery,
  PaginatedCinemasResponse,
  Screen,
  ScreenFormat,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import { buildPaginationMeta, escapeLikePattern, toIsoDateTime } from '../lib/sql.js';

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

export interface CinemasRepository {
  listCinemas(query: CinemaListQuery): Promise<PaginatedCinemasResponse>;
  getCinemaById(cinemaId: string): Promise<Cinema | null>;
  listCinemaScreens(cinemaId: string): Promise<Screen[] | null>;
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

/**
 * Create a Knex-backed repository for public cinema and screen queries.
 */
export function createKnexCinemasRepository(db: Knex): CinemasRepository {
  return {
    async listCinemas(query) {
      const baseQuery = db<CinemaRow>('cinemas');

      if (query.city !== undefined) {
        baseQuery.whereRaw("city ILIKE ? ESCAPE '\\\\'", [escapeLikePattern(query.city)]);
      }
      if (query.isActive !== undefined) {
        baseQuery.where('is_active', query.isActive);
      }
      if (query.q !== undefined) {
        const pattern = `%${escapeLikePattern(query.q)}%`;
        baseQuery.where((qb) => {
          qb.whereRaw("name ILIKE ? ESCAPE '\\\\'", [pattern])
            .orWhereRaw("address ILIKE ? ESCAPE '\\\\'", [pattern])
            .orWhereRaw("city ILIKE ? ESCAPE '\\\\'", [pattern]);
        });
      }

      const countRow = await baseQuery
        .clone()
        .count<{ count: string | number }>('* as count')
        .first();
      const totalItems = Number(countRow?.count ?? 0);

      const offset = (query.page - 1) * query.pageSize;
      const rows = await baseQuery
        .clone()
        .select(...CINEMA_COLUMNS)
        .orderBy('name', 'asc')
        .orderBy('id', 'asc')
        .limit(query.pageSize)
        .offset(offset);

      return {
        data: rows.map(mapCinemaRow),
        pagination: buildPaginationMeta(query.page, query.pageSize, totalItems),
      };
    },

    async getCinemaById(cinemaId) {
      const row = await db<CinemaRow>('cinemas')
        .select(...CINEMA_COLUMNS)
        .where('id', cinemaId)
        .first();

      return row ? mapCinemaRow(row) : null;
    },

    async listCinemaScreens(cinemaId) {
      const cinema = await db<{ id: string }>('cinemas').select('id').where('id', cinemaId).first();

      if (!cinema) {
        return null;
      }

      const rows = await db<ScreenRow>('screens')
        .select(...SCREEN_COLUMNS)
        .where('cinema_id', cinemaId)
        .orderBy('name', 'asc')
        .orderBy('id', 'asc');

      return rows.map(mapScreenRow);
    },
  };
}
