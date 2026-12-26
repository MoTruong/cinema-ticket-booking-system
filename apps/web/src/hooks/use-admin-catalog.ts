import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateConcessionItemRequest,
  CreateGenreRequest,
  CreateMovieRequest,
  CreatePricingRuleRequest,
  UpdateMovieRequest,
} from '@ctbs/shared';
import { adminCatalogApi, type AdminMoviesParams } from '@/lib/admin-catalog-api';

export const adminCatalogKeys = {
  all: ['admin', 'catalog'] as const,
  genres: () => [...adminCatalogKeys.all, 'genres'] as const,
  movies: (params: AdminMoviesParams) => [...adminCatalogKeys.all, 'movies', params] as const,
  moviesPrefix: () => [...adminCatalogKeys.all, 'movies'] as const,
  pricingRules: (cinemaId?: string) =>
    [...adminCatalogKeys.all, 'pricing-rules', cinemaId ?? 'all'] as const,
  pricingRulesPrefix: () => [...adminCatalogKeys.all, 'pricing-rules'] as const,
  concessions: (cinemaId?: string) =>
    [...adminCatalogKeys.all, 'concessions', cinemaId ?? 'all'] as const,
  concessionsPrefix: () => [...adminCatalogKeys.all, 'concessions'] as const,
};

export function useAdminGenresQuery() {
  return useQuery({
    queryKey: adminCatalogKeys.genres(),
    queryFn: adminCatalogApi.listGenres,
  });
}

export function useCreateGenreMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateGenreRequest) => adminCatalogApi.createGenre(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminCatalogKeys.genres() });
      void qc.invalidateQueries({ queryKey: ['catalog', 'genres'] });
    },
  });
}

export function useAdminMoviesQuery(params: AdminMoviesParams) {
  return useQuery({
    queryKey: adminCatalogKeys.movies(params),
    queryFn: () => adminCatalogApi.listMovies(params),
    placeholderData: keepPreviousData,
  });
}

export function useCreateMovieMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateMovieRequest) => adminCatalogApi.createMovie(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminCatalogKeys.moviesPrefix() });
      void qc.invalidateQueries({ queryKey: ['catalog', 'movies'] });
    },
  });
}

export function useUpdateMovieMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ movieId, payload }: { movieId: string; payload: UpdateMovieRequest }) =>
      adminCatalogApi.updateMovie(movieId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminCatalogKeys.moviesPrefix() });
      void qc.invalidateQueries({ queryKey: ['catalog', 'movies'] });
      void qc.invalidateQueries({ queryKey: ['catalog', 'movie'] });
    },
  });
}

export function useAdminPricingRulesQuery(cinemaId?: string) {
  return useQuery({
    queryKey: adminCatalogKeys.pricingRules(cinemaId),
    queryFn: () => adminCatalogApi.listPricingRules(cinemaId),
  });
}

export function useCreatePricingRuleMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreatePricingRuleRequest) => adminCatalogApi.createPricingRule(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminCatalogKeys.pricingRulesPrefix() });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useAdminConcessionsQuery(cinemaId?: string) {
  return useQuery({
    queryKey: adminCatalogKeys.concessions(cinemaId),
    queryFn: () => adminCatalogApi.listConcessions(cinemaId),
  });
}

export function useCreateConcessionMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateConcessionItemRequest) => adminCatalogApi.createConcession(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: adminCatalogKeys.concessionsPrefix() });
      void qc.invalidateQueries({ queryKey: ['catalog', 'concessions'] });
    },
  });
}
