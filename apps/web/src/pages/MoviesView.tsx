import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { MovieCard } from '@/components/movie/MovieCard';
import { MovieSearch } from '@/components/movie/MovieSearch';
import type { CatalogCinema, CatalogMovie } from '@/data/catalog.mock';
import { formatVnDayMonth, formatVnWeekday } from '@/lib/format';
import { cn } from '@/lib/utils';
import { TIME_SLOT_LABELS } from '@/lib/vn-time';

export type MovieFilterKey = 'cinemaId' | 'date' | 'format' | 'timeSlot';

interface MoviesViewProps {
  search: string;
  onSearchChange: (value: string) => void;
  suggestions: CatalogMovie[];
  onPickMovie: (movie: CatalogMovie) => void;
  filters: Record<MovieFilterKey, string>;
  onFilterChange: (key: MovieFilterKey, value: string) => void;
  onClearFilters: () => void;
  cinemas: CatalogCinema[];
  dates: string[];
  formats: string[];
  movies: CatalogMovie[];
  totalMovies: number;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

const selectClass =
  'w-full rounded-xl border border-purple-300 bg-white px-3 py-2.5 text-sm text-brand-dark focus:ring-2 focus:ring-brand focus:outline-none';

/** Movie list with autocomplete search, cinema / date / format / time-slot filters and pagination. */
export function MoviesView(props: MoviesViewProps) {
  const { filters, onFilterChange, page, totalPages, onPageChange } = props;
  const hasFilter = Object.values(filters).some(Boolean) || props.search.trim() !== '';

  const filterSelect = (
    key: MovieFilterKey,
    label: string,
    allLabel: string,
    options: { value: string; label: string }[],
  ) => (
    <label className="space-y-1">
      <span className="text-brand-dark text-xs font-semibold">{label}</span>
      <select
        className={selectClass}
        value={filters[key]}
        onChange={(e) => onFilterChange(key, e.target.value)}
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-brand-dark text-3xl font-extrabold md:text-5xl">Phim</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Tìm phim và lọc theo rạp, ngày chiếu, định dạng hoặc khung giờ.
        </p>
      </div>

      <section
        aria-label="Bộ lọc phim"
        className="space-y-3 rounded-2xl bg-white p-4 shadow-sm md:p-5"
      >
        <MovieSearch
          value={props.search}
          onValueChange={props.onSearchChange}
          suggestions={props.suggestions}
          onPick={props.onPickMovie}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {filterSelect(
            'cinemaId',
            'Rạp',
            'Tất cả rạp',
            props.cinemas.map((c) => ({ value: c.id, label: c.name })),
          )}
          {filterSelect(
            'date',
            'Ngày chiếu',
            'Tất cả ngày',
            props.dates.map((d, i) => ({
              value: d,
              label: `${i === 0 ? 'Hôm nay' : formatVnWeekday(d)}, ${formatVnDayMonth(d)}`,
            })),
          )}
          {filterSelect(
            'format',
            'Định dạng',
            'Tất cả định dạng',
            props.formats.map((f) => ({ value: f, label: f })),
          )}
          {filterSelect(
            'timeSlot',
            'Khung giờ',
            'Cả ngày',
            Object.entries(TIME_SLOT_LABELS).map(([value, label]) => ({ value, label })),
          )}
        </div>
        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground" aria-live="polite">
            {props.totalMovies} phim
          </p>
          {hasFilter && (
            <button
              type="button"
              onClick={props.onClearFilters}
              className="text-brand font-semibold hover:underline"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </section>

      {props.movies.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl bg-white py-12 text-center shadow-sm">
          Không tìm thấy phim phù hợp.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {props.movies.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Phân trang" className="flex items-center justify-center gap-1.5">
          <PageButton
            label="Trang trước"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </PageButton>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <PageButton
              key={p}
              label={`Trang ${p}`}
              current={p === page}
              onClick={() => onPageChange(p)}
            >
              {p}
            </PageButton>
          ))}
          <PageButton
            label="Trang sau"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </PageButton>
        </nav>
      )}
    </div>
  );
}

function PageButton({
  label,
  current,
  disabled,
  onClick,
  children,
}: {
  label: string;
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={current ? 'page' : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'focus-visible:ring-ring flex h-10 min-w-10 items-center justify-center rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:opacity-40',
        current
          ? 'bg-brand text-white'
          : 'text-brand-dark border border-purple-200 bg-white hover:bg-purple-50',
      )}
    >
      {children}
    </button>
  );
}
