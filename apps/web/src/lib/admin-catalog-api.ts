import type {
  ConcessionItem,
  CreateConcessionItemRequest,
  CreateGenreRequest,
  CreateMovieRequest,
  CreatePricingRuleRequest,
  Genre,
  Movie,
  MovieStatus,
  PaginatedMoviesResponse,
  PricingRule,
  UpdateMovieRequest,
} from '@ctbs/shared';
import { apiClient } from './api-client';

export interface AdminMoviesParams {
  q?: string;
  status?: MovieStatus | '';
  page?: number;
  pageSize?: number;
}

/** Generate a URL-friendly slug from Vietnamese or ASCII text. */
export function toSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const adminCatalogApi = {
  listGenres: async (): Promise<Genre[]> => {
    const res = await apiClient.get<{ data: Genre[] }>('/genres');
    return res.data;
  },

  createGenre: (payload: CreateGenreRequest): Promise<Genre> =>
    apiClient.post<Genre>('/genres', payload),

  listMovies: (params: AdminMoviesParams): Promise<PaginatedMoviesResponse> => {
    const query = new URLSearchParams({
      page: String(params.page ?? 1),
      pageSize: String(params.pageSize ?? 5),
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    if (params.q) query.set('q', params.q);
    if (params.status) query.set('status', params.status);
    return apiClient.get<PaginatedMoviesResponse>(`/movies?${query}`);
  },

  createMovie: (payload: CreateMovieRequest): Promise<Movie> =>
    apiClient.post<Movie>('/movies', payload),

  updateMovie: (movieId: string, payload: UpdateMovieRequest): Promise<Movie> =>
    apiClient.patch<Movie>(`/movies/${movieId}`, payload),

  listPricingRules: async (cinemaId?: string): Promise<PricingRule[]> => {
    const query = new URLSearchParams();
    if (cinemaId) query.set('cinemaId', cinemaId);
    const qs = query.toString();
    const res = await apiClient.get<{ data: PricingRule[] }>(
      qs ? `/pricing-rules?${qs}` : '/pricing-rules',
    );
    return res.data;
  },

  createPricingRule: (payload: CreatePricingRuleRequest): Promise<PricingRule> =>
    apiClient.post<PricingRule>('/pricing-rules', payload),

  listConcessions: async (cinemaId?: string): Promise<ConcessionItem[]> => {
    const query = new URLSearchParams();
    if (cinemaId) query.set('cinemaId', cinemaId);
    const qs = query.toString();
    const res = await apiClient.get<{ data: ConcessionItem[] }>(
      qs ? `/concessions?${qs}` : '/concessions',
    );
    return res.data;
  },

  createConcession: (payload: CreateConcessionItemRequest): Promise<ConcessionItem> =>
    apiClient.post<ConcessionItem>('/concessions', payload),
};
