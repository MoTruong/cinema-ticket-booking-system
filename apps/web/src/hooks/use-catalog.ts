import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { catalogApi, type MovieQueryParams, type ShowtimeQueryParams } from '../lib/catalog-api';

export const CATALOG_QUERY_KEYS = {
  movies: (params: MovieQueryParams = {}) => ['movies', params] as const,
  autocomplete: (q: string) => ['movies', 'autocomplete', q.trim().replace(/\s+/g, ' ')] as const,
  movieDetail: (movieId: string) => ['movie', movieId] as const,
  showtimeDetail: (showtimeId: string) => ['showtime', showtimeId] as const,
  cinemas: () => ['cinemas'] as const,
  showtimes: (params: ShowtimeQueryParams = {}) => ['showtimes', params] as const,
};

export function useMoviesQuery(params: MovieQueryParams = {}) {
  return useQuery({
    queryKey: CATALOG_QUERY_KEYS.movies(params),
    queryFn: ({ signal }) => catalogApi.getMovies(params, signal),
  });
}

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

export function useMovieAutocompleteQuery(q: string, delayMs = 250) {
  const normalized = q.trim().replace(/\s+/g, ' ');
  const debounced = useDebouncedValue(normalized, delayMs);
  return useQuery({
    queryKey: CATALOG_QUERY_KEYS.autocomplete(debounced),
    queryFn: ({ signal }) => catalogApi.autocompleteMovies(debounced, signal),
    enabled: debounced.length >= 1,
    staleTime: 30_000,
  });
}

export function useMovieDetailQuery(movieId: string) {
  return useQuery({
    queryKey: CATALOG_QUERY_KEYS.movieDetail(movieId),
    queryFn: () => catalogApi.getMovieDetail(movieId),
    enabled: movieId.length > 0,
  });
}

export function useShowtimeDetailQuery(showtimeId: string) {
  return useQuery({
    queryKey: CATALOG_QUERY_KEYS.showtimeDetail(showtimeId),
    queryFn: () => catalogApi.getShowtimeDetail(showtimeId),
    enabled: showtimeId.length > 0,
  });
}

export function useCinemasQuery() {
  return useQuery({
    queryKey: CATALOG_QUERY_KEYS.cinemas(),
    queryFn: () => catalogApi.getCinemas(),
    staleTime: 5 * 60_000,
  });
}

export function useShowtimesQuery(params: ShowtimeQueryParams = {}, enabled = true) {
  return useQuery({
    queryKey: CATALOG_QUERY_KEYS.showtimes(params),
    queryFn: () => catalogApi.getShowtimes(params),
    enabled,
  });
}
