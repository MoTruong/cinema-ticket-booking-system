import { useSearchParams } from 'react-router';
import { SCREEN_FORMATS } from '@/data/catalog.mock';
import {
  useCinemasQuery,
  useDebouncedValue,
  useMovieAutocompleteQuery,
  useMoviesQuery,
} from '@/hooks/use-catalog';
import { nextVnDates } from '@/lib/vn-time';
import { MoviesView, type MovieFilterKey } from './MoviesView';

const PAGE_SIZE = 8;

export function Component() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const filters: Record<MovieFilterKey, string> = {
    cinemaId: params.get('cinemaId') ?? '',
    date: params.get('date') ?? '',
    format: params.get('format') ?? '',
    timeSlot: params.get('timeSlot') ?? '',
  };
  const page = Math.max(1, Number(params.get('page')) || 1);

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
      { replace: false },
    );

  const debouncedQ = useDebouncedValue(q, 400);

  const moviesQuery = useMoviesQuery({
    q: debouncedQ || undefined,
    cinemaId: filters.cinemaId || undefined,
    date: filters.date || undefined,
    format: filters.format || undefined,
    timeSlot: filters.timeSlot || undefined,
    page,
    limit: PAGE_SIZE,
  });
  const autocompleteQuery = useMovieAutocompleteQuery(q);
  const cinemasQuery = useCinemasQuery();

  const items = moviesQuery.data?.items ?? [];
  const meta = moviesQuery.data?.meta;

  return (
    <MoviesView
      search={q}
      onSearchChange={(value) => update({ q: value })}
      suggestions={autocompleteQuery.data ?? []}
      onPickMovie={(movie) => update({ q: movie.title })}
      filters={filters}
      onFilterChange={(key, value) => update({ [key]: value })}
      onClearFilters={() => setParams({}, { replace: false })}
      cinemas={cinemasQuery.data ?? []}
      dates={nextVnDates(7)}
      formats={SCREEN_FORMATS}
      movies={items}
      totalMovies={meta?.total ?? items.length}
      page={page}
      totalPages={Math.max(1, meta?.totalPages ?? 1)}
      onPageChange={(p) => update({ page: p > 1 ? String(p) : '' })}
    />
  );
}
