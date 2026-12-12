import { ChevronLeft, ChevronRight, Ticket } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatVnd, formatVnShowtime } from '@/lib/format';
import {
  BOOKING_STATUS_LABELS,
  BookingStatusBadge,
  SAMPLE_BOOKINGS,
  type BookingStatus,
  type CustomerBooking,
} from '@/pages/account/booking-shared';

interface BookingHistoryViewProps {
  bookings: CustomerBooking[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  /** '' = all statuses. */
  status: BookingStatus | '';
  onStatusChange: (status: BookingStatus | '') => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export function BookingHistoryView({
  bookings,
  isLoading,
  isError,
  onRetry,
  status,
  onStatusChange,
  page,
  totalPages,
  onPageChange,
}: BookingHistoryViewProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-2xl font-bold">Lịch sử đặt vé</h1>
        <div className="space-y-1.5">
          <label htmlFor="booking-status" className="text-sm font-medium">
            Trạng thái
          </label>
          <select
            id="booking-status"
            value={status}
            onChange={(e) => onStatusChange(e.target.value as BookingStatus | '')}
            className="border-input bg-background focus-visible:ring-ring flex h-10 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none sm:w-48"
          >
            <option value="">Tất cả</option>
            {Object.entries(BOOKING_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <ul aria-busy="true" aria-label="Đang tải lịch sử đặt vé" className="space-y-3">
          {[0, 1, 2].map((i) => (
            <li key={i} className="bg-muted h-28 animate-pulse rounded-xl border" />
          ))}
        </ul>
      ) : isError ? (
        <Card role="alert" className="space-y-3 p-6 text-center">
          <p className="font-medium">Không tải được lịch sử đặt vé.</p>
          <p className="text-muted-foreground text-sm">Vui lòng kiểm tra kết nối và thử lại.</p>
          <Button variant="outline" onClick={onRetry}>
            Thử lại
          </Button>
        </Card>
      ) : bookings.length === 0 ? (
        <Card className="space-y-3 p-8 text-center">
          <Ticket className="text-muted-foreground mx-auto h-10 w-10" aria-hidden />
          <p className="font-medium">
            {status ? 'Không có vé nào ở trạng thái này.' : 'Bạn chưa đặt vé nào.'}
          </p>
          <Link to="/movies" className={buttonVariants()}>
            Đặt vé ngay
          </Link>
        </Card>
      ) : (
        <ul className="space-y-3">
          {bookings.map((b) => (
            <li key={b.bookingCode}>
              <Link
                to={`/account/bookings/${b.bookingCode}`}
                className="bg-card hover:border-primary/60 focus-visible:ring-ring block rounded-xl border p-4 transition-colors focus-visible:ring-2 focus-visible:outline-none"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{b.movieTitle}</p>
                    <p className="text-muted-foreground text-sm">
                      {b.cinemaName} · {formatVnShowtime(b.startsAt)}
                    </p>
                  </div>
                  <BookingStatusBadge status={b.status} />
                </div>
                <div className="text-muted-foreground mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    Mã <span className="text-foreground font-mono">{b.bookingCode}</span> · Ghế{' '}
                    {b.seats.map((s) => s.seatCode).join(', ')}
                  </span>
                  <span className="text-foreground font-semibold">
                    {formatVnd(b.totalAmountVnd)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {!isLoading && !isError && totalPages > 1 && (
        <nav aria-label="Phân trang" className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="icon"
            aria-label="Trang trước"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm" aria-current="page">
            Trang {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Trang sau"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </nav>
      )}
    </section>
  );
}

const PAGE_SIZE = 4;

export function Component() {
  const [params, setParams] = useSearchParams();
  const rawStatus = params.get('status') ?? '';
  const status = Object.keys(BOOKING_STATUS_LABELS).includes(rawStatus)
    ? (rawStatus as BookingStatus)
    : '';
  // shortcut: ?demo=loading|error previews those states and the list is filtered/paged client-side;
  // S2-15 swaps this for useQuery(GET /bookings/me?status&page) and drops the demo param
  const demo = params.get('demo');
  const filtered = SAMPLE_BOOKINGS.filter((b) => !status || b.status === status);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(params.get('page')) || 1), totalPages);

  function update(next: Record<string, string>) {
    setParams((prev) => {
      const merged = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(next)) {
        if (value) merged.set(key, value);
        else merged.delete(key);
      }
      return merged;
    });
  }

  return (
    <BookingHistoryView
      bookings={filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
      isLoading={demo === 'loading'}
      isError={demo === 'error'}
      onRetry={() => update({ demo: '' })}
      status={status}
      onStatusChange={(value) => update({ status: value, page: '' })}
      page={page}
      totalPages={totalPages}
      onPageChange={(value) => update({ page: value > 1 ? String(value) : '' })}
    />
  );
}
