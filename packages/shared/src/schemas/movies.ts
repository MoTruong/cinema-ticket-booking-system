import { z } from '../zod.js';
import {
  AgeRatingSchema,
  createPaginatedResponseSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  MovieStatusSchema,
  PaginationQuerySchema,
  SlugSchema,
  SortOrderSchema,
  UrlSchema,
  UuidSchema,
} from './common.js';

export const GenreSchema = z
  .object({
    id: UuidSchema,
    name: z.string().min(1).max(100).openapi({ example: 'Action' }),
    slug: SlugSchema.max(120),
  })
  .openapi('Genre');

export const CreateGenreRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(100).openapi({ example: 'Action' }),
    slug: SlugSchema.max(120),
  })
  .openapi('CreateGenreRequest');

export const MovieSchema = z
  .object({
    id: UuidSchema,
    title: z.string().min(1).max(255).openapi({ example: 'Dune: Part Two' }),
    slug: SlugSchema,
    synopsis: z.string().nullable().openapi({ example: 'Epic sci-fi saga continues on Arrakis.' }),
    durationMinutes: z.number().int().min(1).max(600).openapi({ example: 166 }),
    releaseDate: IsoDateSchema,
    endDate: IsoDateSchema.nullable(),
    ageRating: AgeRatingSchema,
    language: z.string().min(1).max(50).openapi({ example: 'English' }),
    subtitle: z.string().min(1).max(50).nullable().openapi({ example: 'Vietnamese' }),
    director: z.string().min(1).max(150).nullable().openapi({ example: 'Denis Villeneuve' }),
    castMembers: z.string().nullable().openapi({ example: 'Timothee Chalamet, Zendaya' }),
    posterUrl: UrlSchema.nullable(),
    trailerUrl: UrlSchema.nullable(),
    status: MovieStatusSchema,
    genres: z.array(GenreSchema),
    createdAt: IsoDateTimeSchema,
    updatedAt: IsoDateTimeSchema,
  })
  .openapi('Movie');

export const MOVIE_SORT_FIELDS = ['releaseDate', 'title', 'durationMinutes', 'createdAt'] as const;
export const MovieSortFieldSchema = z.enum(MOVIE_SORT_FIELDS).openapi({
  description: 'Allowed sort column whitelist for movie queries',
  example: 'releaseDate',
});

export const MovieListQuerySchema = PaginationQuerySchema.extend({
  status: MovieStatusSchema.optional(),
  genreId: UuidSchema.optional(),
  q: z.string().trim().min(1).max(150).optional().openapi({ example: 'Dune' }),
  sortBy: MovieSortFieldSchema.default('releaseDate'),
  sortOrder: SortOrderSchema.default('desc'),
});

export const PaginatedMoviesResponseSchema = createPaginatedResponseSchema(
  MovieSchema,
  'PaginatedMoviesResponse',
);

export const MovieAutocompleteQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).openapi({ example: 'Dune' }),
  limit: z.coerce.number().int().min(1).max(20).default(8).openapi({ example: 8 }),
});

export const MovieAutocompleteItemSchema = z
  .object({
    id: UuidSchema,
    title: z.string().min(1).max(255).openapi({ example: 'Dune: Part Two' }),
    slug: SlugSchema,
    posterUrl: UrlSchema.nullable(),
    ageRating: AgeRatingSchema,
    status: MovieStatusSchema,
  })
  .openapi('MovieAutocompleteItem');

export const CreateMovieRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(255).openapi({ example: 'Dune: Part Two' }),
    slug: SlugSchema,
    synopsis: z.string().trim().nullable().optional(),
    durationMinutes: z.number().int().min(1).max(600).openapi({ example: 166 }),
    releaseDate: IsoDateSchema,
    endDate: IsoDateSchema.nullable().optional(),
    ageRating: AgeRatingSchema,
    language: z.string().trim().min(1).max(50).openapi({ example: 'English' }),
    subtitle: z.string().trim().min(1).max(50).nullable().optional(),
    director: z.string().trim().min(1).max(150).nullable().optional(),
    castMembers: z.string().trim().nullable().optional(),
    posterUrl: UrlSchema.nullable().optional(),
    trailerUrl: UrlSchema.nullable().optional(),
    status: MovieStatusSchema.default('coming_soon'),
    genreIds: z.array(UuidSchema).min(1).max(10),
  })
  .refine(
    (data) =>
      data.endDate === undefined || data.endDate === null || data.endDate >= data.releaseDate,
    {
      message: 'endDate must be on or after releaseDate',
      path: ['endDate'],
    },
  )
  .openapi('CreateMovieRequest');

export const UpdateMovieRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    slug: SlugSchema.optional(),
    synopsis: z.string().trim().nullable().optional(),
    durationMinutes: z.number().int().min(1).max(600).optional(),
    releaseDate: IsoDateSchema.optional(),
    endDate: IsoDateSchema.nullable().optional(),
    ageRating: AgeRatingSchema.optional(),
    language: z.string().trim().min(1).max(50).optional(),
    subtitle: z.string().trim().min(1).max(50).nullable().optional(),
    director: z.string().trim().min(1).max(150).nullable().optional(),
    castMembers: z.string().trim().nullable().optional(),
    posterUrl: UrlSchema.nullable().optional(),
    trailerUrl: UrlSchema.nullable().optional(),
    status: MovieStatusSchema.optional(),
    genreIds: z.array(UuidSchema).min(1).max(10).optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one movie field must be provided',
  })
  .refine(
    (data) =>
      data.releaseDate === undefined ||
      data.endDate === undefined ||
      data.endDate === null ||
      data.endDate >= data.releaseDate,
    {
      message: 'endDate must be on or after releaseDate',
      path: ['endDate'],
    },
  )
  .openapi('UpdateMovieRequest');

export type Genre = z.infer<typeof GenreSchema>;
export type CreateGenreRequest = z.infer<typeof CreateGenreRequestSchema>;
export type Movie = z.infer<typeof MovieSchema>;
export type MovieSortField = z.infer<typeof MovieSortFieldSchema>;
export type MovieListQuery = z.infer<typeof MovieListQuerySchema>;
export type PaginatedMoviesResponse = z.infer<typeof PaginatedMoviesResponseSchema>;
export type MovieAutocompleteQuery = z.infer<typeof MovieAutocompleteQuerySchema>;
export type MovieAutocompleteItem = z.infer<typeof MovieAutocompleteItemSchema>;
export type CreateMovieRequest = z.infer<typeof CreateMovieRequestSchema>;
export type UpdateMovieRequest = z.infer<typeof UpdateMovieRequestSchema>;
