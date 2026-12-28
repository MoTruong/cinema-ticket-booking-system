import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { TicketQrCode } from '@/components/booking/TicketQrCode';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { FormError, TextField, type FormProps } from '@/components/ui/form-field';
import { useCancelMyBookingMutation, useMyBookingDetailQuery } from '@/hooks/use-account';
import { useMovieDetailQuery, useShowtimeDetailQuery } from '@/hooks/use-catalog';
import { useFormMutation } from '@/hooks/use-form-mutation';
import { formatVnd, formatVnShowtime } from '@/lib/format';
import {
  BookingStatusBadge,
  SEAT_TYPE_LABELS,
  toCustomerBooking,
  type CustomerBooking,
} from '@/pages/account/booking-shared';

interface CustomerBookingDetailViewProps {
  /** undefined once loaded means not found. */
  booking?: CustomerBooking;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  /** Maps to CancelBookingRequest { reason? }. */
  cancelForm: FormProps<CancelValues>;
}

const cancelSchema = z.object({
  reason: z.string().trim().max(255, 'Lý do hủy tối đa 255 ký tự'),
});
type CancelValues = z.infer<typeof cancelSchema>;

function BackLink() {
  return (
    <Link
      to="/account/bookings"
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Lịch sử đặt vé
    </Link>
  );
}

export function CustomerBookingDetailView({
  booking,
  isLoading,
  isError,
  onRetry,
  cancelForm,
}: CustomerBookingDetailViewProps) {
  const { form, onSubmit, isPending: isCancelling, formError: cancelError } = cancelForm;
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (isLoading) {
    return (
      <section aria-busy="true" aria-label="Đang tải chi tiết vé" className="space-y-4">
        <BackLink />
        <div className="bg-muted h-10 w-1/2 animate-pulse rounded-md" />
        <div className="bg-muted h-64 animate-pulse rounded-xl border" />
      </section>
    );
  }

  if (isError || !booking) {
    return (
      <section className="space-y-4">
        <BackLink />
        <Card role="alert" className="space-y-3 p-6 text-center">
          <p className="font-medium">
            {isError ? 'Không tải được chi tiết vé.' : 'Không tìm thấy vé này.'}
          </p>
          {isError && (
            <Button variant="outline" onClick={onRetry}>
              Thử lại
            </Button>
          )}
        </Card>
      </section>
    );
  }

  // the API enforces the time-based policy; the UI only hides the button for non-confirmed bookings
  const canCancel = booking.status === 'confirmed';
  const tickets = booking.seats.filter((s) => s.ticketQrCode);

  return (
    <section className="space-y-4">
      <BackLink />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{booking.movieTitle}</h1>
          <p className="text-muted-foreground text-sm">
            Mã đặt chỗ <span className="text-foreground font-mono">{booking.bookingCode}</span>
          </p>
        </div>
        <BookingStatusBadge status={booking.status} />
      </div>

      {/* DOM order = mobile order (QR first for the ticket gate, cancel last); from lg the
          grid puts the details back on the left without breaking the focus order */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px] lg:grid-rows-[auto_1fr] lg:items-start">
        <Card className="lg:col-start-2">
          <CardHeader>
            <CardTitle>Vé điện tử</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {tickets.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Mã QR chỉ hiển thị khi đặt vé đã được xác nhận.
              </p>
            ) : (
              tickets.map((s) => (
                <div
                  key={s.seatCode}
                  className="flex items-center gap-3 rounded-md border bg-white p-3 text-gray-900"
                >
                  <TicketQrCode value={s.ticketQrCode!} className="h-20 w-20 shrink-0" />
                  <div className="min-w-0 text-xs">
                    <p className="font-semibold">Ghế {s.seatCode}</p>
                    <p className="font-mono break-all">{s.ticketQrCode}</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <CardHeader>
            <CardTitle>Thông tin đặt vé</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">Rạp</dt>
              <dd>
                {booking.cinemaName} · {booking.roomName}
              </dd>
              <dt className="text-muted-foreground">Suất chiếu</dt>
              <dd>{booking.startsAt ? formatVnShowtime(booking.startsAt) : '—'}</dd>
            </dl>

            <div className="space-y-2">
              <h2 className="font-semibold">Ghế</h2>
              <ul className="divide-border divide-y rounded-md border">
                {booking.seats.map((s) => (
                  <li key={s.seatCode} className="flex justify-between gap-2 px-3 py-2">
                    <span>
                      {s.seatCode}{' '}
                      <span className="text-muted-foreground">
                        ({SEAT_TYPE_LABELS[s.seatType]})
                      </span>
                    </span>
                    <span>{formatVnd(s.unitPriceVnd)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {booking.concessions.length > 0 && (
              <div className="space-y-2">
                <h2 className="font-semibold">Bắp nước</h2>
                <ul className="divide-border divide-y rounded-md border">
                  {booking.concessions.map((c) => (
                    <li key={c.itemName} className="flex justify-between gap-2 px-3 py-2">
                      <span>
                        {c.itemName} <span className="text-muted-foreground">× {c.quantity}</span>
                      </span>
                      <span>{formatVnd(c.lineTotalVnd)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="space-y-1 border-t pt-4">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tiền ghế</dt>
                <dd>{formatVnd(booking.seatsTotalVnd)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Bắp nước</dt>
                <dd>{formatVnd(booking.concessionsTotalVnd)}</dd>
              </div>
              <div className="flex justify-between text-base font-semibold">
                <dt>Tổng cộng</dt>
                <dd className="text-primary">{formatVnd(booking.totalAmountVnd)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {canCancel && (
          <Button
            variant="destructive"
            className="w-full lg:col-start-2"
            onClick={() => setConfirmOpen(true)}
          >
            Hủy vé
          </Button>
        )}
      </div>

      <Dialog
        // closes by itself once the cancel succeeds and the booking is no longer confirmed
        open={confirmOpen && canCancel}
        onClose={() => setConfirmOpen(false)}
        title="Hủy đặt vé này?"
        description={
          <>
            Vé <span className="text-foreground font-mono">{booking.bookingCode}</span> sẽ bị hủy và
            không thể khôi phục. Việc hoàn tiền áp dụng theo chính sách của rạp.
          </>
        }
      >
        <form noValidate onSubmit={onSubmit}>
          <fieldset disabled={isCancelling} className="space-y-4">
            <FormError>{cancelError}</FormError>
            <TextField
              label="Lý do hủy"
              maxLength={255}
              hint="Không bắt buộc."
              error={form.formState.errors.reason?.message}
              {...form.register('reason')}
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                Giữ vé
              </Button>
              <Button type="submit" variant="destructive" aria-busy={isCancelling}>
                {isCancelling ? 'Đang hủy…' : 'Xác nhận hủy vé'}
              </Button>
            </div>
          </fieldset>
        </form>
      </Dialog>
    </section>
  );
}

export function Component() {
  const { bookingCode = '' } = useParams();
  const detailQuery = useMyBookingDetailQuery(bookingCode);
  const cancelMutation = useCancelMyBookingMutation(bookingCode);
  const cancelForm = useFormMutation<CancelValues>({
    schema: cancelSchema,
    defaultValues: { reason: '' },
    allowedFields: ['reason'],
    mutateAsync: ({ reason }) => cancelMutation.mutateAsync(reason ? { reason } : undefined),
  });

  const fallbackShowtimeId =
    detailQuery.data && !detailQuery.data.showtime ? detailQuery.data.showtimeId : '';
  const showtimeQuery = useShowtimeDetailQuery(fallbackShowtimeId);
  const movieQuery = useMovieDetailQuery(
    fallbackShowtimeId ? (showtimeQuery.data?.movieId ?? '') : '',
  );

  const showtimeMeta = showtimeQuery.data
    ? {
        movieTitle: movieQuery.data?.title,
        cinemaName: showtimeQuery.data.cinemaName,
        screenName: showtimeQuery.data.screenName,
        startsAt: showtimeQuery.data.startsAt,
      }
    : undefined;

  const booking = detailQuery.data ? toCustomerBooking(detailQuery.data, showtimeMeta) : undefined;

  return (
    <CustomerBookingDetailView
      booking={booking}
      isLoading={detailQuery.isLoading}
      isError={detailQuery.isError}
      onRetry={() => void detailQuery.refetch()}
      cancelForm={cancelForm}
    />
  );
}
