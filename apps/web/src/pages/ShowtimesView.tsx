import { MapPin, Search } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import type { CatalogCinema, CatalogMovie, CatalogShowtime } from '@/data/catalog.mock';
import { formatVnDayMonth, formatVnTime, formatVnWeekday, formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { TIME_SLOT_LABELS } from '@/lib/vn-time';

export interface ShowtimeRow {
  movie: CatalogMovie;
  groups: { format: string; showtimes: CatalogShowtime[] }[];
}

interface ShowtimesViewProps {
  cinema: CatalogCinema;
  dates: string[];
  date: string;
  onDateChange: (date: string) => void;
  search: string;
  onSearchChange: (value: string) => void;
  formats: string[];
  format: string;
  onFormatChange: (format: string) => void;
  timeSlot: string;
  onTimeSlotChange: (slot: string) => void;
  rows: ShowtimeRow[];
  /** Epoch ms; showtimes that already started are shown crossed out. */
  now: number;
}

const SLOT_OPTIONS = [['', 'Cả ngày'], ...Object.entries(TIME_SLOT_LABELS)] as const;

/** Showtimes of one cinema grouped by date → movie → format, filterable by format and time slot. */
export function ShowtimesView(props: ShowtimesViewProps) {
  const { cinema } = props;
  const datesRef = useRef<HTMLDivElement>(null);

  // a date picked from the URL (or F5) may sit off-screen in the scrolled strip
  useEffect(() => {
    datesRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [props.date]);

  return (
    <div>
      <Link
        to="/showtimes"
        className="hover:text-brand inline-flex items-center gap-1.5 text-sm text-gray-600 transition-colors"
      >
        <span aria-hidden="true">←</span> Đổi rạp
      </Link>

      <h1 className="text-brand-dark mt-1 text-3xl font-extrabold tracking-tight md:text-5xl">
        Chọn phim &amp; suất chiếu
      </h1>

      <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-purple-100 px-4 py-1.5 text-sm text-gray-800">
        <MapPin className="text-brand h-4 w-4 shrink-0" aria-hidden />
        {cinema.name} · {cinema.address}, {cinema.city}
      </p>

      {/* ── Date tabs ── */}
      <div className="mt-6 flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
        <span id="date-label" className="shrink-0 text-lg font-bold text-gray-900 md:w-28">
          Ngày chiếu
        </span>
        {/* only the strip scrolls; edge-to-edge on mobile so the cut-off last day hints at more.
            The padding keeps focus rings from being clipped by the scroll box. */}
        <div
          ref={datesRef}
          role="group"
          aria-labelledby="date-label"
          className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pt-1 pb-2 [scrollbar-width:thin] md:mx-0 md:min-w-0 md:flex-1 md:scroll-px-1 md:gap-4 md:px-1"
        >
          {props.dates.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === props.date}
              onClick={() => props.onDateChange(d)}
              className={cn(
                'focus-visible:ring-ring w-[72px] shrink-0 snap-start rounded-xl py-2 text-center leading-tight transition-colors focus-visible:ring-2 focus-visible:outline-none md:w-28',
                d === props.date
                  ? 'bg-brand text-white'
                  : 'hover:border-brand border border-purple-200 bg-white/60 text-gray-900',
              )}
            >
              <span className="block text-xs whitespace-nowrap md:text-sm">
                {i === 0 ? 'Hôm nay' : formatVnWeekday(d)}
              </span>
              <span className="block text-base font-bold md:text-lg">{formatVnDayMonth(d)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Search + format ── */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row md:gap-4">
        <label className="focus-within:border-brand flex flex-1 items-center gap-3 rounded-xl border border-purple-300 bg-white px-4 py-2.5">
          <Search className="text-brand-dark h-5 w-5 shrink-0" aria-hidden />
          <input
            type="search"
            value={props.search}
            onChange={(e) => props.onSearchChange(e.target.value)}
            placeholder="Tìm theo tên phim"
            aria-label="Tìm phim"
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <select
          aria-label="Định dạng"
          value={props.format}
          onChange={(e) => props.onFormatChange(e.target.value)}
          className="focus:border-brand w-full rounded-xl border border-purple-300 bg-white px-4 py-2.5 text-gray-900 outline-none sm:w-72"
        >
          <option value="">Tất cả định dạng</option>
          {props.formats.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>

      {/* ── Time slots ── */}
      <div role="group" aria-label="Khung giờ" className="mt-3 flex flex-wrap gap-2">
        {SLOT_OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === props.timeSlot}
            onClick={() => props.onTimeSlotChange(value)}
            className={cn(
              'focus-visible:ring-ring rounded-full px-4 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none',
              value === props.timeSlot
                ? 'bg-brand text-white'
                : 'hover:border-brand border border-purple-200 bg-white/60 text-gray-900',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ── Movie list ── */}
      <ul className="mt-4 space-y-3">
        {props.rows.map(({ movie, groups }) => (
          <li
            key={movie.id}
            className="flex flex-col gap-3 rounded-2xl bg-white px-4 py-4 shadow-sm md:flex-row md:items-center md:gap-0 md:px-6"
          >
            <div className="flex shrink-0 items-center gap-4 md:w-[46%] md:gap-6">
              <div className="w-20 shrink-0 overflow-hidden rounded-md md:w-24">
                <MoviePoster movie={movie} />
              </div>
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-bold text-gray-900 md:text-2xl">
                  {movie.title}
                  <AgeRatingBadge rating={movie.ageRating} className="text-sm md:text-base" />
                </h2>
                <p className="mt-1 text-sm text-gray-500 md:text-lg">
                  {movie.durationMinutes} phút · {movie.genres.map((g) => g.name).join(', ')}
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-center gap-4 self-stretch border-t border-gray-300 pt-3 md:ml-2 md:border-t-0 md:border-l md:pt-0 md:pl-8">
              {groups.map((group) => (
                <div key={group.format}>
                  <p className="text-gray-900 md:text-lg">
                    {group.format}
                    {movie.subtitle && <span className="text-gray-500"> · {movie.subtitle}</span>}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2 md:gap-4">
                    {group.showtimes.map((s) =>
                      Date.parse(s.startsAt) <= props.now ? (
                        <span
                          key={s.id}
                          aria-label={`Suất ${formatVnTime(s.startsAt)} đã bắt đầu`}
                          className="w-[88px] cursor-not-allowed rounded-xl border border-gray-200 py-2 text-center text-xl text-gray-300 line-through md:w-32 md:text-2xl"
                        >
                          {formatVnTime(s.startsAt)}
                        </span>
                      ) : (
                        <Link
                          key={s.id}
                          to={`/booking/${s.id}/seats`}
                          aria-label={`Đặt suất ${formatVnTime(s.startsAt)} ${group.format}, giá từ ${formatVnd(s.minPriceVnd)}`}
                          className="hover:border-brand focus-visible:ring-ring w-[88px] rounded-xl border border-gray-300 py-1.5 text-center transition-colors focus-visible:ring-2 focus-visible:outline-none md:w-32"
                        >
                          <span className="block text-xl font-bold text-gray-900 md:text-2xl">
                            {formatVnTime(s.startsAt)}
                          </span>
                          <span className="block text-xs text-gray-500 md:text-sm">
                            {formatVnd(s.minPriceVnd)}
                          </span>
                        </Link>
                      ),
                    )}
                  </div>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>

      {props.rows.length === 0 && (
        <p className="py-12 text-center text-gray-500">Không tìm thấy suất chiếu phù hợp.</p>
      )}
    </div>
  );
}
