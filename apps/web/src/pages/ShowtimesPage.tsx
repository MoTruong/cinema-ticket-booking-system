import { useSearchParams } from 'react-router';
import {
  CINEMAS,
  MOVIES,
  SCREEN_FORMATS,
  SHOWTIME_DATES,
  filterShowtimes,
  foldVietnamese,
} from '@/data/catalog.mock';
import { ShowtimesView, type ShowtimeRow } from './ShowtimesView';
import { TheatersView } from './TheatersView';

// shortcut: groups the in-memory catalog; S2-16 moves this to useShowtimes with the same URL params
export function Component() {
  const [params, setParams] = useSearchParams();
  const cinema = CINEMAS.find((c) => c.id === params.get('cinemaId'));
  if (!cinema) return <TheatersView cinemas={CINEMAS} />;

  const date = params.get('date') ?? SHOWTIME_DATES[0]!;
  const format = params.get('format') ?? '';
  const timeSlot = params.get('timeSlot') ?? '';
  const q = params.get('q') ?? '';

  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const showtimes = filterShowtimes({ cinemaId: cinema.id, date, format, timeSlot }).sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
  const needle = foldVietnamese(q);
  const rows: ShowtimeRow[] = MOVIES.filter((m) => foldVietnamese(m.title).includes(needle))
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
      dates={SHOWTIME_DATES}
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
