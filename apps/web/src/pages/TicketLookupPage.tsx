import { ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { FormError, SubmitButton, TextField } from '@/components/ui/form-field';
import {
  useCancelGuestBookingMutation,
  useGuestBookingLookupMutation,
} from '@/hooks/use-ticket-lookup';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi, type GuestBookingResponse } from '@/lib/catalog-api';
import { formatVnd, formatVnShowtime } from '@/lib/format';
import {
  BookingStatusBadge,
  SEAT_TYPE_LABELS,
  toGuestBooking,
  type CustomerBooking,
  type ShowtimeSummaryMeta,
} from '@/pages/account/booking-shared';

/** Guest lookup result; the API returns the contact details already masked. */
export type GuestBooking = CustomerBooking & {
  contactEmail?: string;
  contactPhone?: string;
  showtimeId?: string;
};

interface TicketLookupViewProps {
  /** Maps to the guest lookup request { bookingCode }. */
  onLookup: (bookingCode: string) => void;
  isLooking?: boolean;
  codeError?: string;
  lookupError?: string;
  /** undefined = nothing looked up yet, null = not found. */
  booking?: GuestBooking | null;
  defaultBookingCode?: string;
  defaultGuestToken?: string;
  /** Maps to CancelBookingRequest { reason?, guestManageToken? }. */
  onCancel: (reason?: string, guestManageToken?: string) => void;
  isCancelling?: boolean;
  cancelError?: string;
}

export function TicketLookupView(props: TicketLookupViewProps) {
  const { booking } = props;
  const [confirmOpen, setConfirmOpen] = useState(false);
  // the API enforces the time-based policy; the UI only hides the button for non-confirmed bookings
  const canCancel = booking?.status === 'confirmed';

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Tra cứu vé</h1>
        <p className="text-muted-foreground text-sm">
          Tra cứu và hủy vé theo mã đặt chỗ dành cho khách vãng lai.
        </p>
      </div>

      <Card className="p-4 md:p-6">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            props.onLookup(String(new FormData(e.currentTarget).get('bookingCode') ?? ''));
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-start"
        >
          <TextField
            label="Mã đặt chỗ"
            name="bookingCode"
            required
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            defaultValue={props.defaultBookingCode}
            placeholder="VD: GS1A2B3C"
            hint="Mã gồm 8 ký tự trong email xác nhận đặt vé."
            error={props.codeError}
            className="flex-1"
            inputMode="text"
          />
          <SubmitButton isPending={props.isLooking} className="sm:mt-7">
            Tra cứu
          </SubmitButton>
        </form>
        <div className="mt-3">
          <FormError>{props.lookupError}</FormError>
        </div>
      </Card>

      <div aria-live="polite">
        {booking === null && (
          <Card role="alert" className="p-6 text-center">
            <p className="font-medium">Không tìm thấy vé với mã đặt chỗ này.</p>
            <p className="text-muted-foreground mt-1 text-sm">
              Kiểm tra lại mã trong email xác nhận đặt vé.
            </p>
          </Card>
        )}

        {booking && (
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>{booking.movieTitle}</CardTitle>
                <p className="text-muted-foreground mt-1 text-sm">
                  Mã đặt chỗ{' '}
                  <span className="text-foreground font-mono">{booking.bookingCode}</span>
                </p>
              </div>
              <BookingStatusBadge status={booking.status} />
            </CardHeader>
            <CardContent className="space-y-5 text-sm">
              <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
                <dt className="text-muted-foreground">Rạp</dt>
                <dd>
                  {booking.cinemaName} · {booking.roomName}
                </dd>
                <dt className="text-muted-foreground">Suất chiếu</dt>
                <dd>{booking.startsAt ? formatVnShowtime(booking.startsAt) : '—'}</dd>
                <dt className="text-muted-foreground">Ghế</dt>
                <dd>
                  {booking.seats
                    .map((s) => `${s.seatCode} (${SEAT_TYPE_LABELS[s.seatType]})`)
                    .join(', ')}
                </dd>
                {booking.contactEmail && (
                  <>
                    <dt className="text-muted-foreground">Email</dt>
                    <dd className="font-mono">{booking.contactEmail}</dd>
                  </>
                )}
                {booking.contactPhone && (
                  <>
                    <dt className="text-muted-foreground">Số điện thoại</dt>
                    <dd className="font-mono">{booking.contactPhone}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">Tổng cộng</dt>
                <dd className="text-primary font-semibold">{formatVnd(booking.totalAmountVnd)}</dd>
              </dl>

              {(booking.contactEmail || booking.contactPhone) && (
                <p className="text-muted-foreground flex items-center gap-2 text-xs">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
                  Thông tin liên hệ đã được ẩn một phần (****) để bảo vệ dữ liệu cá nhân.
                </p>
              )}

              {canCancel && (
                <Button
                  variant="destructive"
                  className="w-full sm:w-auto"
                  onClick={() => setConfirmOpen(true)}
                >
                  Hủy vé
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {booking && (
        <Dialog
          // closes by itself once the cancel succeeds and the booking is no longer confirmed
          open={confirmOpen && canCancel}
          onClose={() => setConfirmOpen(false)}
          title="Hủy đặt vé này?"
          description={
            <>
              Vé <span className="text-foreground font-mono">{booking.bookingCode}</span> sẽ bị hủy
              và không thể khôi phục. Việc hoàn tiền áp dụng theo chính sách của rạp.
            </>
          }
        >
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              props.onCancel(
                String(fd.get('reason') ?? '').trim() || undefined,
                String(fd.get('guestManageToken') ?? '').trim() || undefined,
              );
            }}
          >
            <fieldset disabled={props.isCancelling} className="space-y-4">
              <FormError>{props.cancelError}</FormError>
              <TextField
                label="Mã quản lý hủy vé (từ email)"
                name="guestManageToken"
                required
                maxLength={256}
                defaultValue={props.defaultGuestToken}
                placeholder="VD: gst_..."
                hint="Bắt buộc để xác thực quyền hủy vé khách vãng lai."
              />
              <TextField label="Lý do hủy" name="reason" maxLength={255} hint="Không bắt buộc." />
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                  Giữ vé
                </Button>
                <Button type="submit" variant="destructive" aria-busy={props.isCancelling}>
                  {props.isCancelling ? 'Đang hủy…' : 'Xác nhận hủy vé'}
                </Button>
              </div>
            </fieldset>
          </form>
        </Dialog>
      )}
    </section>
  );
}

async function resolveShowtimeMeta(
  showtimeId: string | undefined,
): Promise<ShowtimeSummaryMeta | undefined> {
  if (!showtimeId) return undefined;
  try {
    const showtime = await catalogApi.getShowtimeDetail(showtimeId);
    let movieTitle: string | undefined;
    try {
      const movie = await catalogApi.getMovieDetail(showtime.movieId);
      movieTitle = movie.title;
    } catch {
      movieTitle = undefined;
    }
    return {
      movieTitle,
      cinemaName: showtime.cinemaName,
      screenName: showtime.screenName,
      startsAt: showtime.startsAt,
    };
  } catch {
    return undefined;
  }
}

export function Component() {
  const [params, setParams] = useSearchParams();
  const codeFromUrl = params.get('code')?.trim().toUpperCase() ?? '';
  const tokenFromUrl = params.get('token')?.trim() ?? '';
  const lookupMutation = useGuestBookingLookupMutation();
  const cancelMutation = useCancelGuestBookingMutation();

  const [booking, setBooking] = useState<GuestBooking | null>();
  const [showtimeMeta, setShowtimeMeta] = useState<ShowtimeSummaryMeta | undefined>();
  const [codeError, setCodeError] = useState<string>();
  const [lookupError, setLookupError] = useState<string>();
  const [cancelError, setCancelError] = useState<string>();
  const autoLookedUpRef = useRef<string | null>(null);

  const performLookup = async (rawCode: string, syncUrl: boolean) => {
    const code = rawCode.trim().toUpperCase();
    setCodeError(code ? undefined : 'Vui lòng nhập mã đặt chỗ.');
    setLookupError(undefined);
    if (!code) return;

    if (syncUrl) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('code', code);
          return next;
        },
        { replace: false },
      );
    }

    try {
      const res = await lookupMutation.mutateAsync({
        bookingCode: code,
        ...(tokenFromUrl ? { guestManageToken: tokenFromUrl } : {}),
      });
      const meta = await resolveShowtimeMeta(res.showtimeId);
      setShowtimeMeta(meta);
      setBooking(toGuestBooking(res, meta));
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setBooking(null);
      } else {
        setLookupError(
          err instanceof Error ? err.message : 'Không thể tra cứu lúc này. Vui lòng thử lại sau.',
        );
        setBooking(undefined);
      }
    }
  };

  useEffect(() => {
    if (!codeFromUrl || autoLookedUpRef.current === codeFromUrl) return;
    autoLookedUpRef.current = codeFromUrl;
    void performLookup(codeFromUrl, false);
  });

  return (
    <TicketLookupView
      booking={booking}
      defaultBookingCode={codeFromUrl}
      defaultGuestToken={tokenFromUrl}
      codeError={codeError}
      lookupError={lookupError}
      isLooking={lookupMutation.isPending}
      onLookup={(raw) => void performLookup(raw, true)}
      onCancel={(reason, guestManageToken) => {
        if (!booking) return;
        const token = guestManageToken ?? (tokenFromUrl || undefined);
        if (!token) {
          setCancelError('Vui lòng nhập mã quản lý hủy vé (gst_...) để xác thực.');
          return;
        }
        setCancelError(undefined);
        cancelMutation
          .mutateAsync({ bookingCode: booking.bookingCode, reason, guestManageToken: token })
          .then(async (updated: GuestBookingResponse) => {
            const meta = showtimeMeta ?? (await resolveShowtimeMeta(updated.showtimeId));
            setBooking(toGuestBooking(updated, meta));
          })
          .catch((err) => {
            setCancelError(err instanceof Error ? err.message : 'Không thể hủy vé lúc này.');
          });
      }}
      isCancelling={cancelMutation.isPending}
      cancelError={cancelError}
    />
  );
}
