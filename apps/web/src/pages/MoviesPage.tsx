import { useSearchParams } from 'react-router';
import {
  CINEMAS,
  MOVIES,
  SCREEN_FORMATS,
  SHOWTIME_DATES,
  filterShowtimes,
  foldVietnamese,
  searchMovies,
} from '@/data/catalog.mock';
import { MoviesView, type MovieFilterKey } from './MoviesView';

const PAGE_SIZE = 4;

// shortcut: filters the in-memory catalog; S2-16 moves this to useMovies / useShowtimes with the same URL params
export function Component() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filters: Record<MovieFilterKey, string> = {
    cinemaId: params.get('cinemaId') ?? '',
    date: params.get('date') ?? '',
    format: params.get('format') ?? '',
    timeSlot: params.get('timeSlot') ?? '',
  };

  const update = (changes: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      },
      { replace: true },
    );

  const showtimeFilter = Object.values(filters).some(Boolean);
  const movieIdsWithShowtimes = new Set(filterShowtimes(filters).map((s) => s.movieId));
  const needle = foldVietnamese(q);
  const matched = MOVIES.filter(
    (m) =>
      foldVietnamese(m.title).includes(needle) &&
      (!showtimeFilter || movieIdsWithShowtimes.has(m.id)),
  );

  const totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.get('page')) || 1), totalPages);

  return (
    <MoviesView
      search={q}
      onSearchChange={(value) => update({ q: value })}
      suggestions={searchMovies(q)}
      onPickMovie={(movie) => update({ q: movie.title })}
      filters={filters}
      onFilterChange={(key, value) => update({ [key]: value })}
      onClearFilters={() => setParams({}, { replace: true })}
      cinemas={CINEMAS}
      dates={SHOWTIME_DATES}
      formats={SCREEN_FORMATS}
      movies={matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
      totalMovies={matched.length}
      page={page}
      totalPages={totalPages}
      onPageChange={(p) => update({ page: p > 1 ? String(p) : '' })}
    />
  );
}
