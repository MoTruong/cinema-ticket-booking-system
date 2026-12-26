// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogMovie, CatalogShowtime } from '@/data/catalog.mock';
import type * as CatalogHooks from '@/hooks/use-catalog';
import { Component as MoviesPage } from './MoviesPage';

const mockUseMoviesQuery = vi.fn();
const mockUseMovieAutocompleteQuery = vi.fn();
const mockUseShowtimesQuery = vi.fn();
const mockUseCinemasQuery = vi.fn();

vi.mock('@/hooks/use-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof CatalogHooks>();
  return {
    ...actual,
    useMoviesQuery: (params?: unknown) => mockUseMoviesQuery(params),
    useMovieAutocompleteQuery: (q: string) => mockUseMovieAutocompleteQuery(q),
    useShowtimesQuery: (params?: unknown, enabled?: boolean) =>
      mockUseShowtimesQuery(params, enabled),
    useCinemasQuery: () => mockUseCinemasQuery(),
  };
});

const PAST_MOVIE: CatalogMovie = {
  id: 'movie-past',
  title: 'Phim Chỉ Còn Suất Cũ',
  synopsis: null,
  durationMinutes: 110,
  releaseDate: '2026-11-01',
  ageRating: 'T16',
  subtitle: 'Phụ đề Việt',
  director: null,
  castMembers: null,
  posterUrl: null,
  status: 'now_showing',
  genres: [],
};

const FUTURE_MOVIE: CatalogMovie = {
  id: 'movie-future',
  title: 'Phim Còn Suất Sắp Chiếu',
  synopsis: null,
  durationMinutes: 120,
  releaseDate: '2026-12-01',
  ageRating: 'T13',
  subtitle: 'Phụ đề Việt',
  director: null,
  castMembers: null,
  posterUrl: null,
  status: 'now_showing',
  genres: [],
};

function renderMoviesPage(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <MoviesPage />
    </MemoryRouter>,
  );
}

describe('MoviesPage showtime filtering (upcomingOnly)', () => {
  beforeEach(() => {
    mockUseMoviesQuery.mockReset().mockReturnValue({
      data: {
        items: [PAST_MOVIE, FUTURE_MOVIE],
        meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
      },
    });
    mockUseMovieAutocompleteQuery.mockReset().mockReturnValue({
      data: [],
      isPending: false,
    });
    mockUseCinemasQuery.mockReset().mockReturnValue({
      data: [
        {
          id: 'cinema-1',
          name: 'AURA Bến Thành',
          address: '26 Lê Lợi',
          city: 'TP. Hồ Chí Minh',
          imageUrl: '/theaters/ben-thanh.jpg',
        },
      ],
    });
    mockUseShowtimesQuery.mockReset().mockReturnValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('requests upcomingOnly=true and excludes movies whose showtimes have already started', () => {
    const now = Date.now();
    const showtimes: CatalogShowtime[] = [
      {
        id: 'st-past',
        movieId: PAST_MOVIE.id,
        cinemaId: 'cinema-1',
        cinemaName: 'AURA Bến Thành',
        screenName: 'Phòng 1',
        format: '2D',
        startsAt: new Date(now - 60 * 60 * 1000).toISOString(),
        minPriceVnd: 75000,
      },
      {
        id: 'st-future',
        movieId: FUTURE_MOVIE.id,
        cinemaId: 'cinema-1',
        cinemaName: 'AURA Bến Thành',
        screenName: 'Phòng 1',
        format: '2D',
        startsAt: new Date(now + 60 * 60 * 1000).toISOString(),
        minPriceVnd: 75000,
      },
    ];
    mockUseShowtimesQuery.mockReturnValue({ data: showtimes });

    renderMoviesPage('/movies?cinemaId=cinema-1');

    expect(mockUseShowtimesQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        cinemaId: 'cinema-1',
        date: undefined,
        status: 'on_sale',
        upcomingOnly: true,
        limit: 100,
      }),
      true,
    );
    expect(screen.getByRole('heading', { name: FUTURE_MOVIE.title })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: PAST_MOVIE.title })).toBeNull();
    expect(screen.getByText('1 phim')).toBeTruthy();
  });

  it('shows empty state when a cinema has only past showtimes', () => {
    mockUseShowtimesQuery.mockReturnValue({
      data: [
        {
          id: 'st-past-only',
          movieId: PAST_MOVIE.id,
          cinemaId: 'cinema-1',
          cinemaName: 'AURA Bến Thành',
          screenName: 'Phòng 1',
          format: '2D',
          startsAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
          minPriceVnd: 75000,
        },
      ],
    });

    renderMoviesPage('/movies?cinemaId=cinema-1');

    expect(screen.getByText('0 phim')).toBeTruthy();
    expect(screen.getByText('Không tìm thấy phim phù hợp.')).toBeTruthy();
  });
});
