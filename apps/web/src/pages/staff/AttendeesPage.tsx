import { Link, useParams } from 'react-router';
import { AttendeesTable } from '@/components/staff/AttendeesTable';
import { buttonVariants } from '@/components/ui/button';
import { useOpsContext } from '@/hooks/use-ops';
import { useStaffShowtime } from '@/hooks/use-staff';
import { formatVnTime } from '@/lib/format';
import { vnDateKey } from '@/lib/vn-time';

export function Component() {
  const { showtimeId = '' } = useParams();
  const { role, scope } = useOpsContext();
  const showtime = useStaffShowtime(showtimeId);
  const detail = showtime.data;
  const outsideScope = role !== 'admin' && !!detail && detail.cinemaId !== scope.cinemaId;

  if (showtime.isPending) return <p>Đang tải suất chiếu…</p>;
  if (showtime.isError || !detail) return <p role="alert">Không tải được suất chiếu.</p>;
  if (outsideScope) return <p role="alert">Suất chiếu không thuộc cụm rạp được gán.</p>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Khán giả · {detail.movieTitle}</h1>
        <p className="text-sm text-muted-foreground">
          {detail.cinemaName} · {detail.screenName} · {formatVnTime(detail.startsAt)}
        </p>
      </div>
      <Link
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
        to={`/staff/check-in?${new URLSearchParams({ cinemaId: detail.cinemaId, date: vnDateKey(detail.startsAt), showtimeId })}`}
      >
        Soát vé suất này
      </Link>
      <AttendeesTable showtimeId={showtimeId} />
    </div>
  );
}
