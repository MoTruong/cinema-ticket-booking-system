import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { BOOKING_STATUSES, type Booking, type BookingStatus } from '@ctbs/shared';
import {
  AdminTable,
  readTableQuery,
  StatusBadge,
  type AdminTableColumn,
  type StatusTone,
} from '@/components/admin/AdminTable';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useCinemasQuery } from '@/hooks/use-catalog';
import { useOpsContext } from '@/hooks/use-ops';
import { useOpsBookingDetailQuery, useOpsBookingsQuery } from '@/hooks/use-ops-bookings';
import { useOpsShowtimesQuery } from '@/hooks/use-showtime-ops';
import { formatVnd, formatVnDate, formatVnShowtime, formatVnTime } from '@/lib/format';
import { BOOKING_STATUS_LABELS, SEAT_TYPE_LABELS } from '@/pages/account/booking-shared';

const BOOKING_STATUS_TONES: Record<BookingStatus, StatusTone> = {
  pending_payment: 'amber',
  confirmed: 'green',
  cancelled: 'red',
  expired: 'gray',
  refunded: 'purple',
};

const BOOKING_CODE_REGEX = /^[A-Z0-9-]{4,16}$/;

interface BookingDetailDialogProps {
  bookingCode: string;
  fallbackRow?: Booking;
  onClose: () => void;
}

function BookingDetailDialog({ bookingCode, fallbackRow, onClose }: BookingDetailDialogProps) {
  const detailQuery = useOpsBookingDetailQuery(bookingCode);
  const booking = detailQuery.data ?? fallbackRow;

  return (
    <Dialog
      open={Boolean(bookingCode)}
      onClose={onClose}
      title={`Chi tiết đơn ${bookingCode}`}
      className="max-w-2xl"
    >
      {detailQuery.isPending && !booking ? (
        <div className="space-y-3" aria-busy="true" aria-label="Đang tải chi tiết đơn">
          <div className="bg-muted h-6 w-2/3 animate-pulse rounded" />
          <div className="bg-muted h-32 animate-pulse rounded" />
        </div>
      ) : detailQuery.isError && !booking ? (
        <div role="alert" className="space-y-3 text-sm">
          <p className="text-destructive">Không tải được chi tiết đơn đặt chỗ này.</p>
          <Button type="button" variant="outline" onClick={() => void detailQuery.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : booking ? (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <p className="text-muted-foreground text-xs">Mã đặt chỗ</p>
              <p className="font-mono text-base font-bold">{booking.bookingCode}</p>
            </div>
            <StatusBadge tone={BOOKING_STATUS_TONES[booking.status]}>
              {BOOKING_STATUS_LABELS[booking.status]}
            </StatusBadge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs font-semibold uppercase">Suất chiếu</p>
              <p className="font-medium">
                {booking.showtime?.movieTitle ?? `Đơn ${booking.bookingCode}`}
              </p>
              <p className="text-muted-foreground text-xs">
                {booking.showtime?.cinemaName ?? 'Aura Cinema'} ·{' '}
                {booking.showtime?.screenName ?? 'Phòng chiếu'}
                {booking.showtime?.format ? ` · ${booking.showtime.format}` : ''}
              </p>
              <p className="text-xs">
                {booking.showtime?.startsAt ? formatVnShowtime(booking.showtime.startsAt) : '—'}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-muted-foreground text-xs font-semibold uppercase">Khách hàng</p>
              <p className="font-medium">{booking.customerName}</p>
              <p className="text-xs break-all">{booking.customerEmail}</p>
              <p className="text-xs">{booking.customerPhone}</p>
              <p className="text-muted-foreground text-xs">
                {booking.userId ? 'Thành viên' : 'Khách vãng lai'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-muted-foreground text-xs font-semibold uppercase">
              Ghế ({booking.seats.length})
            </p>
            <ul className="divide-border divide-y rounded-md border">
              {booking.seats.map((seat) => (
                <li
                  key={seat.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div>
                    <span className="font-semibold">{seat.seatCode}</span>{' '}
                    <span className="text-muted-foreground">
                      ({SEAT_TYPE_LABELS[seat.seatType]})
                    </span>
                    {seat.checkedInAt && (
                      <span className="ml-2 text-xs text-emerald-700">
                        · Đã soát {formatVnShowtime(seat.checkedInAt)}
                      </span>
                    )}
                  </div>
                  <span className="tabular-nums">{formatVnd(seat.unitPriceVnd)}</span>
                </li>
              ))}
            </ul>
          </div>

          {booking.concessions.length > 0 && (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs font-semibold uppercase">Bắp nước</p>
              <ul className="divide-border divide-y rounded-md border">
                {booking.concessions.map((c) => (
                  <li key={c.id} className="flex justify-between gap-2 px-3 py-2">
                    <span>
                      {c.itemName} <span className="text-muted-foreground">× {c.quantity}</span>
                    </span>
                    <span className="tabular-nums">{formatVnd(c.lineTotalVnd)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <dl className="space-y-1 border-t pt-3">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Tiền ghế</dt>
              <dd className="tabular-nums">{formatVnd(booking.seatsTotalVnd)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Bắp nước</dt>
              <dd className="tabular-nums">{formatVnd(booking.concessionsTotalVnd)}</dd>
            </div>
            <div className="flex justify-between text-base font-bold">
              <dt>Tổng cộng</dt>
              <dd className="text-primary tabular-nums">{formatVnd(booking.totalAmountVnd)}</dd>
            </div>
          </dl>

          <dl className="text-muted-foreground grid gap-1 border-t pt-3 text-xs sm:grid-cols-2">
            <div>Tạo lúc: {formatVnShowtime(booking.createdAt)}</div>
            {booking.confirmedAt && <div>Xác nhận: {formatVnShowtime(booking.confirmedAt)}</div>}
            {booking.cancelledAt && <div>Đã hủy: {formatVnShowtime(booking.cancelledAt)}</div>}
            {booking.cancellationReason && <div>Lý do: {booking.cancellationReason}</div>}
          </dl>
        </div>
      ) : null}
    </Dialog>
  );
}

/** Manager (cinema-scoped) and Admin (chain-wide) booking list & detail screen. */
export function Component() {
  const [params, setParams] = useSearchParams();
  const { role, scope } = useOpsContext();
  const isAdmin = role === 'admin';

  const { q, page, pageSize } = readTableQuery(params);
  const rawStatus = params.get('status') ?? '';
  const statusFilter: BookingStatus | undefined = (BOOKING_STATUSES as readonly string[]).includes(
    rawStatus,
  )
    ? (rawStatus as BookingStatus)
    : undefined;
  const showtimeIdFilter = params.get('showtimeId') ?? '';
  const effectiveCinemaId = isAdmin ? (params.get('cinemaId') ?? '') : (scope.cinemaId ?? '');
  const selectedBookingCode = params.get('booking')?.trim().toUpperCase() ?? '';

  const normalizedSearch = q.trim().toUpperCase();
  const isSearchInvalid = normalizedSearch.length > 0 && !BOOKING_CODE_REGEX.test(normalizedSearch);

  const cinemasQuery = useCinemasQuery();
  const showtimesQuery = useOpsShowtimesQuery(
    {
      cinemaId: effectiveCinemaId || undefined,
      pageSize: 100,
    },
    isAdmin || Boolean(scope.cinemaId),
  );

  const bookingsQuery = useOpsBookingsQuery(
    {
      cinemaId: effectiveCinemaId || undefined,
      showtimeId: showtimeIdFilter || undefined,
      status: statusFilter,
      bookingCode: normalizedSearch && !isSearchInvalid ? normalizedSearch : undefined,
      page,
      pageSize,
    },
    (isAdmin || Boolean(scope.cinemaId)) && !isSearchInvalid,
  );

  const rows = isSearchInvalid ? [] : (bookingsQuery.data?.data ?? []);
  const total = isSearchInvalid ? 0 : (bookingsQuery.data?.pagination.totalItems ?? 0);
  const selectedFallback = rows.find((r) => r.bookingCode === selectedBookingCode);

  function setSelectedBooking(code: string | null) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (code) next.set('booking', code);
        else next.delete('booking');
        return next;
      },
      { replace: false },
    );
  }

  const columns: AdminTableColumn<Booking>[] = useMemo(
    () => [
      {
        header: 'Mã đặt chỗ',
        className: 'w-[14%]',
        render: (b) => <span className="font-mono font-semibold">{b.bookingCode}</span>,
      },
      {
        header: 'Suất chiếu',
        className: 'w-[28%]',
        render: (b) => (
          <div>
            <p className="font-medium">{b.showtime?.movieTitle ?? `Đơn ${b.bookingCode}`}</p>
            <p className="text-muted-foreground text-xs">
              {b.showtime?.cinemaName ?? 'Aura Cinema'} · {b.showtime?.screenName ?? 'Phòng chiếu'}
              {b.showtime?.startsAt ? ` · ${formatVnShowtime(b.showtime.startsAt)}` : ''}
            </p>
          </div>
        ),
      },
      {
        header: 'Khách hàng',
        className: 'w-[18%]',
        render: (b) => (
          <div>
            <p className="font-medium">{b.customerName}</p>
            <p className="text-muted-foreground text-xs">{b.customerPhone}</p>
          </div>
        ),
      },
      {
        header: 'Ghế',
        className: 'w-[12%]',
        render: (b) => (b.seats.length > 0 ? b.seats.map((s) => s.seatCode).join(', ') : '—'),
      },
      {
        header: 'Tổng tiền',
        className: 'w-[11%]',
        render: (b) => (
          <span className="font-semibold tabular-nums">{formatVnd(b.totalAmountVnd)}</span>
        ),
      },
      {
        header: 'Trạng thái',
        className: 'w-[10%]',
        render: (b) => (
          <StatusBadge tone={BOOKING_STATUS_TONES[b.status]}>
            {BOOKING_STATUS_LABELS[b.status]}
          </StatusBadge>
        ),
      },
      {
        header: 'Thao tác',
        className: 'w-[7%]',
        render: (b) => (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedBooking(b.bookingCode)}
          >
            Chi tiết
          </Button>
        ),
      },
    ],
    [],
  );

  const showtimeOptions = useMemo(
    () =>
      (showtimesQuery.data?.data ?? []).map((st) => ({
        label: `${st.movieTitle} · ${formatVnTime(st.startsAt)} ${formatVnDate(st.startsAt)}`,
        value: st.id,
      })),
    [showtimesQuery.data],
  );

  const selects = useMemo(() => {
    const items = [];
    if (isAdmin) {
      items.push({
        label: 'Tất cả cụm rạp',
        param: 'cinemaId',
        options: (cinemasQuery.data ?? []).map((c) => ({ label: c.name, value: c.id })),
        className: 'w-full sm:w-44',
        clears: ['showtimeId'],
      });
    }
    items.push(
      {
        label: 'Tất cả suất chiếu',
        param: 'showtimeId',
        options: showtimeOptions,
        className: 'w-full sm:w-60',
      },
      {
        label: 'Trạng thái',
        param: 'status',
        options: BOOKING_STATUSES.map((s) => ({ label: BOOKING_STATUS_LABELS[s], value: s })),
        className: 'w-full sm:w-36',
      },
    );
    return items;
  }, [isAdmin, cinemasQuery.data, showtimeOptions]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">
          {isAdmin ? 'Quản lý đặt chỗ toàn chuỗi' : 'Quản lý đặt chỗ cụm rạp'}
        </h1>
        {!isAdmin && <span className="text-muted-foreground text-sm">{scope.label}</span>}
      </div>

      {isSearchInvalid && (
        <p className="text-muted-foreground text-xs">
          Mã đặt chỗ cần từ 4–16 ký tự chữ/số/gạch ngang (VD: CNM-8X4K2P9Q).
        </p>
      )}

      <AdminTable
        rows={rows}
        rowKey={(b) => b.id}
        columns={columns}
        total={total}
        unit="đơn đặt chỗ"
        isLoading={!isSearchInvalid && bookingsQuery.isPending}
        isError={!isSearchInvalid && bookingsQuery.isError}
        search={{ placeholder: 'Tìm chính xác mã đặt chỗ (VD: CNM-8X4K2P9Q)' }}
        selects={selects}
      />

      {selectedBookingCode && (
        <BookingDetailDialog
          bookingCode={selectedBookingCode}
          fallbackRow={selectedFallback}
          onClose={() => setSelectedBooking(null)}
        />
      )}
    </div>
  );
}
