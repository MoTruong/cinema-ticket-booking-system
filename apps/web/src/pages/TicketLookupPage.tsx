import { zodResolver } from '@hookform/resolvers/zod';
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
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { TicketQrCode } from '@/components/booking/TicketQrCode';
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
import { getApiErrorMessage } from '@/lib/form-errors';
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
  canManage: boolean;
};

const BOOKING_CODE_PATTERN = /^CNM-[A-Z0-9]{8}$/;

export function normalizeBookingCode(raw: string): string {
  return raw.trim().toUpperCase();
}

const lookupSchema = z.object({
  bookingCode: z
    .string()
    .transform((v) => normalizeBookingCode(v))
    .refine((v) => v.length > 0, 'Vui lòng nhập mã đặt chỗ.')
    .refine(
      (v) => BOOKING_CODE_PATTERN.test(v),
      'Mã đặt chỗ phải có dạng CNM- kèm 8 ký tự (VD: CNM-8X4K2P9Q).',
    ),
});

type LookupFormValues = z.infer<typeof lookupSchema>;

const cancelSchema = z.object({
  guestManageToken: z
    .string()
    .trim()
    .min(16, 'Vui lòng nhập mã quản lý hủy vé hợp lệ từ email (tối thiểu 16 ký tự).')
    .max(256, 'Mã quản lý hủy vé tối đa 256 ký tự.'),
  reason: z.string().trim().max(255, 'Lý do hủy tối đa 255 ký tự.').optional(),
});

type CancelFormValues = z.infer<typeof cancelSchema>;

function mapCancelErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case 'BOOKING_NOT_FOUND':
        return 'Mã quản lý hủy vé không hợp lệ hoặc đã hết hạn.';
      case 'CANCELLATION_CUTOFF_PASSED':
        return 'Đã quá thời hạn hủy vé trước giờ chiếu theo quy định của rạp.';
      case 'SHOWTIME_ALREADY_STARTED':
        return 'Suất chiếu đã bắt đầu nên không thể hủy vé.';
      case 'TICKET_ALREADY_CHECKED_IN':
        return 'Vé đã được soát tại rạp nên không thể hủy.';
      case 'BOOKING_NOT_CANCELLABLE':
        return 'Đơn đặt vé ở trạng thái hiện tại không thể hủy.';
      default:
        return err.message || 'Không thể hủy vé lúc này.';
    }
  }
  return getApiErrorMessage(err, 'Không thể hủy vé lúc này.');
}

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
  hasTokenInUrl?: boolean;
  /** Maps to CancelBookingRequest { reason?, guestManageToken? }. */
  onCancel: (reason?: string, guestManageToken?: string) => void;
  isCancelling?: boolean;
  cancelError?: string;
  tokenError?: string;
}

const LOOKUP_STEPS = [
  { icon: Mail, title: 'Mở email xác nhận', text: 'Tìm email Aura Cinema gửi sau khi đặt vé.' },
  {
    icon: ClipboardCopy,
    title: 'Sao chép mã',
    text: 'Mã đặt chỗ có dạng CNM- kèm 8 ký tự, VD: CNM-8X4K2P9Q.',
  },
  { icon: Ticket, title: 'Xem hoặc hủy vé', text: 'Dán mã vào ô trên và bấm Tra cứu.' },
];

const DT = 'text-muted-foreground mb-1 flex items-center gap-1.5 text-xs';

export function TicketLookupView(props: TicketLookupViewProps) {
  const { booking } = props;
  const [confirmOpen, setConfirmOpen] = useState(false);

  const lookupForm = useForm<LookupFormValues>({
    resolver: zodResolver(lookupSchema),
    defaultValues: { bookingCode: props.defaultBookingCode ?? '' },
  });

  const cancelForm = useForm<CancelFormValues>({
    resolver: zodResolver(cancelSchema),
    defaultValues: { guestManageToken: props.defaultGuestToken ?? '', reason: '' },
  });

  const { reset: resetLookup } = lookupForm;
  const { reset: resetCancel } = cancelForm;

  useEffect(() => {
    resetLookup({ bookingCode: props.defaultBookingCode ?? '' });
  }, [props.defaultBookingCode, resetLookup]);

  useEffect(() => {
    if (confirmOpen) {
      resetCancel({ guestManageToken: props.defaultGuestToken ?? '', reason: '' });
    }
  }, [props.defaultGuestToken, confirmOpen, resetCancel]);

  // the API enforces the time-based policy; the UI only hides the button for non-confirmed bookings
  const canCancel = booking?.status === 'confirmed';
  const qrSeats =
    booking?.canManage && booking.status === 'confirmed'
      ? booking.seats.filter((s) => Boolean(s.ticketQrCode))
      : [];

  const inputId = useId();
  const displayedCodeError = lookupForm.formState.errors.bookingCode?.message ?? props.codeError;
  const displayedTokenError =
    cancelForm.formState.errors.guestManageToken?.message ?? props.tokenError;
  const displayedReasonError = cancelForm.formState.errors.reason?.message;
  const describedBy = displayedCodeError ? `${inputId}-error` : `${inputId}-hint`;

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
            onSubmit={lookupForm.handleSubmit((values) => props.onLookup(values.bookingCode))}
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
                  required
                  maxLength={16}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  inputMode="text"
                  placeholder="VD: CNM-8X4K2P9Q"
                  aria-invalid={displayedCodeError ? true : undefined}
                  aria-describedby={describedBy}
                  className="h-12 w-full rounded-xl bg-transparent pr-3 pl-11 font-mono text-lg tracking-widest text-gray-900 uppercase placeholder:font-sans placeholder:text-base placeholder:tracking-normal placeholder:text-gray-400 placeholder:normal-case focus-visible:ring-2 focus-visible:ring-purple-300 focus-visible:outline-none"
                  {...lookupForm.register('bookingCode')}
                />
              </div>
              <SubmitButton
                isPending={props.isLooking}
                className="bg-brand hover:bg-brand-dark h-12 rounded-xl px-8 text-base font-semibold"
              >
                Tra cứu
              </SubmitButton>
            </div>
            {displayedCodeError ? (
              <p
                id={`${inputId}-error`}
                className="inline-block rounded-md bg-white px-2 py-0.5 text-xs font-medium text-red-600"
              >
                {displayedCodeError}
              </p>
            ) : (
              <p id={`${inputId}-hint`} className="px-2 text-xs text-purple-100">
                Mã có dạng CNM- kèm 8 ký tự trong email xác nhận đặt vé.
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
            <p className="font-semibold">
              {props.hasTokenInUrl
                ? 'Không tìm thấy vé hoặc liên kết quản lý đã hết hạn.'
                : 'Không tìm thấy vé với mã đặt chỗ này.'}
            </p>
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

              {qrSeats.length > 0 && (
                <div className="space-y-3 rounded-2xl border border-purple-100 bg-purple-50/50 p-4">
                  <p className="text-sm font-semibold text-gray-900">Mã QR vào rạp</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {qrSeats.map((s) => (
                      <div
                        key={s.seatCode}
                        className="flex items-center gap-3 rounded-xl border bg-white p-3 text-gray-900"
                      >
                        <TicketQrCode value={s.ticketQrCode!} className="h-16 w-16 shrink-0" />
                        <div className="min-w-0 text-xs">
                          <p className="font-semibold">Ghế {s.seatCode}</p>
                          <p className="font-mono break-all text-gray-600">{s.ticketQrCode}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {canCancel && !booking.canManage && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Tra cứu bằng mã đặt chỗ không hiển thị mã QR vào rạp. Dùng liên kết quản lý hoặc
                  nhập mã quản lý từ email để hủy vé.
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
            onSubmit={cancelForm.handleSubmit((values) =>
              props.onCancel(values.reason || undefined, values.guestManageToken),
            )}
          >
            <fieldset disabled={props.isCancelling} className="space-y-4">
              <FormError>{props.cancelError}</FormError>
              <TextField
                label="Mã quản lý hủy vé (từ email)"
                required
                maxLength={256}
                error={displayedTokenError}
                placeholder="VD: gst_..."
                hint="Bắt buộc để xác thực quyền hủy vé khách vãng lai."
                {...cancelForm.register('guestManageToken')}
              />
              <TextField
                label="Lý do hủy"
                maxLength={255}
                error={displayedReasonError}
                hint="Không bắt buộc."
                {...cancelForm.register('reason')}
              />
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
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
  const codeFromUrl = normalizeBookingCode(params.get('code') ?? '');
  const tokenFromUrl = params.get('token')?.trim() ?? '';
  const lookupMutation = useGuestBookingLookupMutation();
  const cancelMutation = useCancelGuestBookingMutation();

  const [booking, setBooking] = useState<GuestBooking | null>();
  const [showtimeMeta, setShowtimeMeta] = useState<ShowtimeSummaryMeta | undefined>();
  const [codeError, setCodeError] = useState<string>();
  const [lookupError, setLookupError] = useState<string>();
  const [cancelError, setCancelError] = useState<string>();
  const [tokenError, setTokenError] = useState<string>();
  const autoLookedUpKeyRef = useRef<string | null>(null);

  const performLookup = async (rawCode: string, syncUrl: boolean) => {
    const code = normalizeBookingCode(rawCode);
    setLookupError(undefined);
    setCancelError(undefined);
    setTokenError(undefined);

    if (!code) {
      setCodeError('Vui lòng nhập mã đặt chỗ.');
      return;
    }
    if (!BOOKING_CODE_PATTERN.test(code)) {
      setCodeError('Mã đặt chỗ phải có dạng CNM- kèm 8 ký tự (VD: CNM-8X4K2P9Q).');
      return;
    }
    setCodeError(undefined);

    const isSameCodeAsUrl = code === codeFromUrl;
    const effectiveToken = isSameCodeAsUrl ? tokenFromUrl : '';
    const lookupKey = `${code}|${effectiveToken}`;
    autoLookedUpKeyRef.current = lookupKey;

    if (syncUrl && !isSameCodeAsUrl) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('code', code);
          next.delete('token');
          return next;
        },
        { replace: false },
      );
    }

    try {
      const res = await lookupMutation.mutateAsync({
        bookingCode: code,
        ...(effectiveToken ? { guestManageToken: effectiveToken } : {}),
      });
      const meta = res.showtime ? undefined : await resolveShowtimeMeta(res.showtimeId);
      setShowtimeMeta(meta);
      setBooking(toGuestBooking(res, meta));
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        setBooking(null);
      } else {
        setLookupError(getApiErrorMessage(err, 'Không thể tra cứu lúc này. Vui lòng thử lại sau.'));
        setBooking(undefined);
      }
    }
  };

  useEffect(() => {
    if (!codeFromUrl) {
      autoLookedUpKeyRef.current = null;
      return;
    }
    const key = `${codeFromUrl}|${tokenFromUrl}`;
    if (autoLookedUpKeyRef.current === key) return;
    autoLookedUpKeyRef.current = key;
    void performLookup(codeFromUrl, false);
  }, [codeFromUrl, tokenFromUrl]);

  return (
    <TicketLookupView
      booking={booking}
      defaultBookingCode={codeFromUrl}
      defaultGuestToken={tokenFromUrl}
      hasTokenInUrl={Boolean(tokenFromUrl)}
      codeError={codeError}
      lookupError={lookupError}
      isLooking={lookupMutation.isPending}
      onLookup={(raw) => void performLookup(raw, true)}
      onCancel={(reason, guestManageToken) => {
        if (!booking) return;
        const token = (guestManageToken ?? tokenFromUrl).trim();
        if (token.length < 16) {
          setTokenError('Vui lòng nhập mã quản lý hủy vé hợp lệ từ email (tối thiểu 16 ký tự).');
          return;
        }
        setTokenError(undefined);
        setCancelError(undefined);
        cancelMutation
          .mutateAsync({ bookingCode: booking.bookingCode, reason, guestManageToken: token })
          .then(async (updated: GuestBookingResponse) => {
            const meta = updated.showtime
              ? undefined
              : (showtimeMeta ?? (await resolveShowtimeMeta(updated.showtimeId)));
            const mapped = toGuestBooking(updated, meta);
            setBooking({
              ...mapped,
              contactEmail: mapped.contactEmail ?? booking.contactEmail,
              contactPhone: mapped.contactPhone ?? booking.contactPhone,
              canManage: false,
            });
          })
          .catch((err) => {
            setCancelError(mapCancelErrorMessage(err));
          });
      }}
      isCancelling={cancelMutation.isPending}
      cancelError={cancelError}
      tokenError={tokenError}
    />
  );
}
