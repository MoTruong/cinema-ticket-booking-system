import { useSearchParams } from 'react-router';
import { SCREEN_FORMATS, foldVietnamese } from '@/data/catalog.mock';
import { useCinemasQuery, useMoviesQuery, useShowtimesQuery } from '@/hooks/use-catalog';
import { nextVnDates } from '@/lib/vn-time';
import { ShowtimesView, type ShowtimeRow } from './ShowtimesView';
import { TheatersView } from './TheatersView';

export function Component() {
  const [params, setParams] = useSearchParams();
  const cinemasQuery = useCinemasQuery();
  const cinemas = cinemasQuery.data ?? [];
  const cinema = cinemas.find((c) => c.id === params.get('cinemaId'));

  const dates = nextVnDates(7);
  const date = params.get('date') ?? dates[0]!;
  const format = params.get('format') ?? '';
  const timeSlot = params.get('timeSlot') ?? '';
  const q = params.get('q') ?? '';

  const showtimesQuery = useShowtimesQuery(
    {
      cinemaId: cinema?.id,
      date,
      format: format || undefined,
      timeSlot: timeSlot || undefined,
      status: 'on_sale',
    },
    Boolean(cinema),
  );
  const moviesQuery = useMoviesQuery({ limit: 100 });

  if (!cinema) {
    if (cinemasQuery.isLoading) {
      return (
        <div className="space-y-4 py-4" aria-busy="true" aria-label="Đang tải danh sách rạp">
          <div className="bg-muted h-10 w-48 animate-pulse rounded-lg" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-muted h-56 animate-pulse rounded-2xl" />
            ))}
          </div>
        </div>
      );
    }
    return <TheatersView cinemas={cinemas} />;
  }

  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: false },
    );

  const showtimes = [...(showtimesQuery.data ?? [])].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
  const needle = foldVietnamese(q);
  const movies = moviesQuery.data?.items ?? [];

  const rows: ShowtimeRow[] = movies
    .filter((m) => foldVietnamese(m.title).includes(needle))
    .map((movie) => {
      const own = showtimes.filter((s) => s.movieId === movie.id);
      const groups = SCREEN_FORMATS.map((f) => ({
        format: f,
        showtimes: own.filter((s) => s.format === f),
      })).filter((g) => g.showtimes.length > 0);
      return { movie, groups };
    })
    .filter((row) => row.groups.length > 0);

  return (
    <ShowtimesView
      cinema={cinema}
      dates={dates}
      date={date}
      onDateChange={(d) => set('date', d)}
      search={q}
      onSearchChange={(value) => set('q', value)}
      formats={SCREEN_FORMATS}
      format={format}
      onFormatChange={(f) => set('format', f)}
      timeSlot={timeSlot}
      onTimeSlotChange={(slot) => set('timeSlot', slot)}
      rows={rows}
      now={Date.now()}
    />
  );
}
