import type {
  AgeRating,
  Genre,
  Movie,
  MovieAutocompleteItem,
  MovieAutocompleteQuery,
  MovieListQuery,
  MovieSortField,
  MovieStatus,
  PaginatedMoviesResponse,
} from '@ctbs/shared';
import type { Knex } from 'knex';
import {
  buildPaginationMeta,
  escapeLikePattern,
  normalizeVietnameseSearch,
  toIsoDate,
  toIsoDateTime,
  toNullableIsoDate,
} from '../lib/sql.js';

export const MOVIE_SORT_COLUMN_MAP: Record<MovieSortField, string> = {
  releaseDate: 'movies.release_date',
  title: 'movies.title',
  durationMinutes: 'movies.duration_minutes',
  createdAt: 'movies.created_at',
};

interface GenreRow {
  id: string;
  name: string;
  slug: string;
}

interface MovieGenreJoinRow extends GenreRow {
  movie_id: string;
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

interface MovieAutocompleteRow {
  id: string;
  title: string;
  slug: string;
  poster_url: string | null;
  age_rating: AgeRating;
  status: MovieStatus;
}

export interface MoviesRepository {
  listGenres(): Promise<Genre[]>;
  listMovies(query: MovieListQuery): Promise<PaginatedMoviesResponse>;
  autocompleteMovies(query: MovieAutocompleteQuery): Promise<MovieAutocompleteItem[]>;
  getMovieById(movieId: string): Promise<Movie | null>;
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

function selectMovieColumns(db: Knex) {
  return [
    'movies.id',
    'movies.title',
    'movies.slug',
    'movies.synopsis',
    'movies.duration_minutes',
    db.raw("to_char(movies.release_date, 'YYYY-MM-DD') as release_date"),
    db.raw("to_char(movies.end_date, 'YYYY-MM-DD') as end_date"),
    'movies.age_rating',
    'movies.language',
    'movies.subtitle',
    'movies.director',
    'movies.cast_members',
    'movies.poster_url',
    'movies.trailer_url',
    'movies.status',
    'movies.created_at',
    'movies.updated_at',
  ];
}

async function fetchGenresByMovieIds(
  db: Knex,
  movieIds: readonly string[],
): Promise<Map<string, Genre[]>> {
  const grouped = new Map<string, Genre[]>();
  if (movieIds.length === 0) {
    return grouped;
  }

  const rows = await db<MovieGenreJoinRow>('movie_genres as mg')
    .join('genres as g', 'g.id', 'mg.genre_id')
    .select('mg.movie_id', 'g.id', 'g.name', 'g.slug')
    .whereIn('mg.movie_id', movieIds)
    .orderBy('g.name', 'asc')
    .orderBy('g.id', 'asc');

  for (const row of rows) {
    const list = grouped.get(row.movie_id) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      slug: row.slug,
    });
    grouped.set(row.movie_id, list);
  }

  return grouped;
}

/**
 * Create a Knex-backed repository for public genre, movie catalog, and autocomplete queries.
 */
export function createKnexMoviesRepository(db: Knex): MoviesRepository {
  return {
    async listGenres() {
      const rows = await db<GenreRow>('genres')
        .select('id', 'name', 'slug')
        .orderBy('name', 'asc')
        .orderBy('id', 'asc');

      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
      }));
    },

    async listMovies(query) {
      const baseQuery = db<MovieRow>('movies');

      if (query.status !== undefined) {
        baseQuery.where('movies.status', query.status);
      }
      if (query.genreId !== undefined) {
        const genreId = query.genreId;
        baseQuery.whereExists((subQuery) => {
          subQuery
            .select('movie_genres.movie_id')
            .from('movie_genres')
            .whereRaw('movie_genres.movie_id = movies.id')
            .andWhere('movie_genres.genre_id', genreId);
        });
      }
      if (query.q !== undefined) {
        const normalized = normalizeVietnameseSearch(query.q, false);
        if (normalized.length > 0) {
          baseQuery.whereRaw("immutable_unaccent(movies.title) ILIKE ? ESCAPE '\\'", [
            `%${escapeLikePattern(normalized)}%`,
          ]);
        }
      }

      const countRow = await baseQuery
        .clone()
        .count<{ count: string | number }>('* as count')
        .first();
      const totalItems = Number(countRow?.count ?? 0);

      const sortColumn = MOVIE_SORT_COLUMN_MAP[query.sortBy];
      const offset = (query.page - 1) * query.pageSize;

      const rows = await baseQuery
        .clone()
        .select(...selectMovieColumns(db))
        .orderBy(sortColumn, query.sortOrder)
        .orderBy('movies.id', 'asc')
        .limit(query.pageSize)
        .offset(offset);

      const genresByMovieId = await fetchGenresByMovieIds(
        db,
        rows.map((row) => row.id),
      );

      return {
        data: rows.map((row) => mapMovieRow(row, genresByMovieId.get(row.id) ?? [])),
        pagination: buildPaginationMeta(query.page, query.pageSize, totalItems),
      };
    },

    async autocompleteMovies(query) {
      const normalized = normalizeVietnameseSearch(query.q, false);
      if (normalized.length === 0) {
        return [];
      }

      const escaped = escapeLikePattern(normalized);
      const rows = await db<MovieAutocompleteRow>('movies')
        .select(
          'movies.id',
          'movies.title',
          'movies.slug',
          'movies.poster_url',
          'movies.age_rating',
          'movies.status',
        )
        .whereRaw("immutable_unaccent(movies.title) ILIKE ? ESCAPE '\\'", [`%${escaped}%`])
        .orderByRaw(
          "CASE WHEN immutable_unaccent(movies.title) ILIKE ? ESCAPE '\\' THEN 0 ELSE 1 END ASC",
          [`${escaped}%`],
        )
        .orderByRaw(
          "CASE movies.status WHEN 'now_showing' THEN 0 WHEN 'coming_soon' THEN 1 ELSE 2 END ASC",
        )
        .orderBy('movies.release_date', 'desc')
        .orderBy('movies.title', 'asc')
        .orderBy('movies.id', 'asc')
        .limit(query.limit);

      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        slug: row.slug,
        posterUrl: row.poster_url,
        ageRating: row.age_rating,
        status: row.status,
      }));
    },

    async getMovieById(movieId) {
      const row = await db<MovieRow>('movies')
        .select(...selectMovieColumns(db))
        .where('movies.id', movieId)
        .first();

      if (!row) {
        return null;
      }

      const genresByMovieId = await fetchGenresByMovieIds(db, [row.id]);
      return mapMovieRow(row, genresByMovieId.get(row.id) ?? []);
    },
  };
}
