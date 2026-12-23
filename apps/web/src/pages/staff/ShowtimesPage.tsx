import { Link, useSearchParams } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useOpsContext } from '@/hooks/use-ops';
import { useStaffCinemas, useStaffShowtimes } from '@/hooks/use-staff';
import { formatVnTime } from '@/lib/format';
import { vnDateKey } from '@/lib/vn-time';

const SELECT_CLASS =
  'border-input bg-card focus-visible:ring-ring h-10 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none';

export function Component() {
  const { role, scope } = useOpsContext();
  const [params, setParams] = useSearchParams();
  const isAdmin = role === 'admin';
  const cinemas = useStaffCinemas(isAdmin);
  const cinemaId = isAdmin ? (params.get('cinemaId') ?? '') : (scope.cinemaId ?? '');
  const date = params.get('date') ?? vnDateKey(new Date());
  const showtimes = useStaffShowtimes(cinemaId, date);

  function update(key: string, value: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Suất chiếu tại rạp</h1>
      <Card className="flex flex-wrap gap-3 p-5">
        {isAdmin && (
          <label className="flex flex-col gap-1 text-sm">
            Cụm rạp
            <select
              aria-label="Cụm rạp"
              className={SELECT_CLASS}
              value={cinemaId}
              onChange={(event) => update('cinemaId', event.target.value)}
            >
              <option value="">Chọn cụm rạp</option>
              {(cinemas.data ?? []).map((cinema) => (
                <option key={cinema.id} value={cinema.id}>
                  {cinema.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          Ngày chiếu
          <Input
            aria-label="Ngày chiếu"
            type="date"
            value={date}
            onChange={(event) => update('date', event.target.value)}
          />
        </label>
      </Card>
      {!cinemaId && <p>Chọn cụm rạp để xem suất chiếu.</p>}
      {showtimes.isPending && cinemaId && <p>Đang tải suất chiếu…</p>}
      {showtimes.isError && <p role="alert">Không tải được suất chiếu.</p>}
      {showtimes.data?.length === 0 && <p>Không có suất chiếu khả dụng trong ngày này.</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {(showtimes.data ?? []).map((showtime) => (
          <li key={showtime.id}>
            <Card className="h-full p-5">
              <p className="font-semibold">{showtime.movieTitle}</p>
              <p className="text-sm text-muted-foreground">
                {showtime.screenName} · {formatVnTime(showtime.startsAt)}
              </p>
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                <Link
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  to={`/staff/showtimes/${showtime.id}/attendees`}
                >
                  Khán giả
                </Link>
                <Link
                  className={buttonVariants({ size: 'sm' })}
                  to={`/staff/check-in?${new URLSearchParams({ cinemaId, date, showtimeId: showtime.id })}`}
                >
                  Soát vé
                </Link>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
