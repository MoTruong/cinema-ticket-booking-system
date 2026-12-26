import {
  Armchair,
  CalendarDays,
  ClipboardCopy,
  Mail,
  MapPin,
  Phone,
  Search,
  SearchX,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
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

const LOOKUP_STEPS = [
  { icon: Mail, title: 'Mở email xác nhận', text: 'Tìm email Aura Cinema gửi sau khi đặt vé.' },
  { icon: ClipboardCopy, title: 'Sao chép mã', text: 'Mã đặt chỗ gồm 8 ký tự, VD: GS1A2B3C.' },
  { icon: Ticket, title: 'Xem hoặc hủy vé', text: 'Dán mã vào ô trên và bấm Tra cứu.' },
];

const DT = 'text-muted-foreground mb-1 flex items-center gap-1.5 text-xs';

export function TicketLookupView(props: TicketLookupViewProps) {
  const { booking } = props;
  const [confirmOpen, setConfirmOpen] = useState(false);
  // the API enforces the time-based policy; the UI only hides the button for non-confirmed bookings
  const canCancel = booking?.status === 'confirmed';

  const inputId = useId();
  const describedBy = props.codeError ? `${inputId}-error` : `${inputId}-hint`;

  return (
    <section className="mx-auto max-w-4xl space-y-8">
      <div className="bg-brand-dark relative overflow-hidden rounded-3xl bg-[url(/ticket-lookup-bg.jpg)] bg-cover bg-center px-5 py-10 text-white shadow-lg md:px-10 md:py-14">
        <div className="relative mx-auto max-w-xl space-y-6 text-center">
          <div className="space-y-2">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/30">
              <Ticket className="h-7 w-7" aria-hidden />
            </span>
            <h1 className="text-3xl font-extrabold md:text-4xl">Tra cứu vé</h1>
          </div>

          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              props.onLookup(String(new FormData(e.currentTarget).get('bookingCode') ?? ''));
            }}
            className="space-y-2 text-left"
          >
            <label htmlFor={inputId} className="sr-only">
              Mã đặt chỗ
            </label>
            <div className="flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-xl sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2"
                  aria-hidden
                />
                <input
                  id={inputId}
                  name="bookingCode"
                  required
                  maxLength={20}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  inputMode="text"
                  defaultValue={props.defaultBookingCode}
                  placeholder="VD: GS1A2B3C"
                  aria-invalid={props.codeError ? true : undefined}
                  aria-describedby={describedBy}
                  className="h-12 w-full rounded-xl bg-transparent pr-3 pl-11 font-mono text-lg tracking-widest text-gray-900 uppercase placeholder:font-sans placeholder:text-base placeholder:tracking-normal placeholder:text-gray-400 placeholder:normal-case focus-visible:ring-2 focus-visible:ring-purple-300 focus-visible:outline-none"
                />
              </div>
              <SubmitButton
                isPending={props.isLooking}
                className="bg-brand hover:bg-brand-dark h-12 rounded-xl px-8 text-base font-semibold"
              >
                Tra cứu
              </SubmitButton>
            </div>
            {props.codeError ? (
              <p
                id={`${inputId}-error`}
                className="inline-block rounded-md bg-white px-2 py-0.5 text-xs font-medium text-red-600"
              >
                {props.codeError}
              </p>
            ) : (
              <p id={`${inputId}-hint`} className="px-2 text-xs text-purple-100">
                Mã gồm 8 ký tự trong email xác nhận đặt vé.
              </p>
            )}
            <FormError>{props.lookupError}</FormError>
          </form>
        </div>
      </div>

      {booking === undefined && (
        <div className="space-y-5">
          <ol className="grid gap-4 sm:grid-cols-3">
            {LOOKUP_STEPS.map(({ icon: Icon, title, text }, i) => (
              <li
                key={title}
                className="flex items-start gap-3 rounded-2xl border border-purple-200 bg-white/70 p-4"
              >
                <span className="text-brand-dark grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-purple-100">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <p className="text-brand-dark font-semibold">
                    {i + 1}. {title}
                  </p>
                  <p className="text-muted-foreground text-sm">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-muted-foreground text-center text-sm">
            Có tài khoản?{' '}
            <Link to="?auth=login" className="text-brand font-semibold hover:underline">
              Đăng nhập để xem toàn bộ lịch sử vé <span aria-hidden>→</span>
            </Link>
          </p>
        </div>
      )}

      <div aria-live="polite">
        {booking === null && (
          <div
            role="alert"
            className="flex flex-col items-center rounded-3xl border border-dashed border-purple-300 bg-white/70 px-6 py-10 text-center"
          >
            <span className="text-brand-dark mb-3 grid h-14 w-14 place-items-center rounded-full bg-purple-100">
              <SearchX className="h-7 w-7" aria-hidden />
            </span>
            <p className="font-semibold">Không tìm thấy vé với mã đặt chỗ này.</p>
            <p className="text-muted-foreground mt-1 text-sm">
              Kiểm tra lại mã trong email xác nhận đặt vé.
            </p>
          </div>
        )}

        {booking && (
          <article className="flex flex-col overflow-hidden rounded-3xl bg-white shadow-lg md:flex-row">
            <div className="flex-1 space-y-5 p-6 md:p-8">
              <div>
                <p className="text-brand text-xs font-semibold tracking-widest uppercase">
                  Vé xem phim
                </p>
                <h2 className="text-2xl font-extrabold text-gray-900">{booking.movieTitle}</h2>
              </div>

              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className={DT}>
                    <MapPin className="text-brand h-4 w-4" aria-hidden /> Rạp
                  </dt>
                  <dd className="font-medium">
                    {booking.cinemaName} · {booking.roomName}
                  </dd>
                </div>
                <div>
                  <dt className={DT}>
                    <CalendarDays className="text-brand h-4 w-4" aria-hidden /> Suất chiếu
                  </dt>
                  <dd className="font-medium">
                    {booking.startsAt ? formatVnShowtime(booking.startsAt) : '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className={DT}>
                    <Armchair className="text-brand h-4 w-4" aria-hidden /> Ghế
                  </dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {booking.seats.map((s) => (
                      <span
                        key={s.seatCode}
                        className="rounded-md bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-700"
                      >
                        {s.seatCode} ({SEAT_TYPE_LABELS[s.seatType]})
                      </span>
                    ))}
                  </dd>
                </div>
                {booking.contactEmail && (
                  <div className="min-w-0">
                    <dt className={DT}>
                      <Mail className="text-brand h-4 w-4" aria-hidden /> Email
                    </dt>
                    <dd className="font-mono break-all">{booking.contactEmail}</dd>
                  </div>
                )}
                {booking.contactPhone && (
                  <div>
                    <dt className={DT}>
                      <Phone className="text-brand h-4 w-4" aria-hidden /> Số điện thoại
                    </dt>
                    <dd className="font-mono">{booking.contactPhone}</dd>
                  </div>
                )}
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
            </div>

            {/* perforation: dashed tear line with notches cut in the page background */}
            <div aria-hidden className="relative h-6 shrink-0 md:h-auto md:w-6">
              <span className="absolute inset-x-6 top-1/2 border-t-2 border-dashed border-purple-200 md:inset-x-auto md:inset-y-6 md:top-auto md:left-1/2 md:border-t-0 md:border-l-2" />
              <span className="bg-background absolute top-0 -left-3 h-6 w-6 rounded-full md:-top-3 md:left-0" />
              <span className="bg-background absolute top-0 -right-3 h-6 w-6 rounded-full md:top-auto md:right-auto md:-bottom-3 md:left-0" />
            </div>

            <div className="flex flex-col items-center justify-center gap-4 bg-purple-50 p-6 text-center md:w-64 md:p-8">
              <div>
                <p className="text-muted-foreground text-xs">Mã đặt chỗ</p>
                <p className="text-brand-dark font-mono text-2xl font-extrabold tracking-widest">
                  {booking.bookingCode}
                </p>
              </div>
              <BookingStatusBadge status={booking.status} />
              <div>
                <p className="text-muted-foreground text-xs">Tổng cộng</p>
                <p className="text-brand-dark text-xl font-extrabold tabular-nums">
                  {formatVnd(booking.totalAmountVnd)}
                </p>
              </div>
            </div>
          </article>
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
      const meta = res.showtime ? undefined : await resolveShowtimeMeta(res.showtimeId);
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
            const meta = updated.showtime
              ? undefined
              : (showtimeMeta ?? (await resolveShowtimeMeta(updated.showtimeId)));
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
