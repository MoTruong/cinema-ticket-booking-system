import { CircleX, Clock, Copy, TimerOff } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { TWO_COLUMN } from '@/components/booking/layout';
import { useAuth } from '@/contexts/auth-context';
import { clearPersistedBookingState, useBooking } from '@/contexts/booking-context';
import { useCreateBookingMutation, useReleaseHoldMutation } from '@/hooks/use-booking';
import { useMovieDetailQuery, useShowtimeDetailQuery } from '@/hooks/use-catalog';
import { ApiClientError } from '@/lib/api-client';
import { authApi } from '@/lib/auth-api';
import { bookingApi, type CreateBookingPayload } from '@/lib/booking-api';
import { catalogApi } from '@/lib/catalog-api';
import { formatVnd } from '@/lib/format';
import { summarizeOrder } from '@/lib/order-summary';
import { useCountdown } from '@/lib/use-countdown';
import { cn } from '@/lib/utils';
import {
  toCustomerBooking,
  toGuestBooking,
  type CustomerBooking,
  type ShowtimeSummaryMeta,
} from '@/pages/account/booking-shared';

type Method = 'card' | 'bank' | 'qr';
type PaymentProvider = NonNullable<CreateBookingPayload['paymentProvider']>;

const METHOD_TO_PROVIDER: Record<Method, PaymentProvider> = {
  card: 'mock_card',
  bank: 'mock_vnpay',
  qr: 'mock_gateway',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PendingPaymentSession {
  bookingCode: string;
  paymentUrl: string;
  paymentCheckoutToken: string;
  guestManageToken: string | null;
}

const METHODS: { id: Method; title: string; desc: string; icon: string; cta: string }[] = [
  {
    id: 'card',
    title: 'Thẻ tín dụng / Ghi nợ',
    desc: 'Visa, Mastercard, JCB',
    icon: '/payment/card.webp',
    cta: 'Tiếp tục với thẻ',
  },
  {
    id: 'bank',
    title: 'Thẻ ATM / Tài khoản ngân hàng',
    desc: 'Ngân hàng nội địa',
    icon: '/payment/bank.webp',
    cta: 'Tiếp tục với ngân hàng',
  },
  {
    id: 'qr',
    title: 'Quét mã QR',
    desc: 'Thanh toán bằng ứng dụng ngân hàng',
    icon: '/payment/qr.webp',
    cta: 'Tiếp tục với mã QR',
  },
];

const PRIMARY_BUTTON =
  'bg-brand hover:bg-brand-dark flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-60';

export interface PaymentViewProps {
  bookingCode?: string | null;
  summary: ReturnType<typeof summarizeOrder>;
  holdExpiresAt: string;
  failed: boolean;
  /** Forces the timeout state (demo); it also shows when the countdown reaches 0. */
  timedOut?: boolean;
  isPending: boolean;
  onPay: (method: Method) => void;
  onRetry: () => void;
  onCancel: () => void;
}

export function PaymentView({
  bookingCode,
  summary,
  holdExpiresAt,
  failed,
  timedOut,
  isPending,
  onPay,
  onRetry,
  onCancel,
}: PaymentViewProps) {
  const [method, setMethod] = useState<Method>('qr');
  const { secondsLeft, label } = useCountdown(Date.parse(holdExpiresAt));
  const expired = timedOut || secondsLeft === 0;
  const cta = METHODS.find((m) => m.id === method)?.cta;

  return (
    <>
      <h1 className="sr-only">Thanh toán</h1>
      <div className={TWO_COLUMN}>
        <div className="min-w-0 flex-1 rounded-xl bg-white p-4 shadow-sm md:p-6">
          {expired ? (
            <div role="alert" className="flex flex-col items-center py-8 text-center">
              <TimerOff className="mb-3 h-12 w-12 text-red-600" aria-hidden />
              <h2 className="text-lg font-bold text-gray-900">Hết thời gian giữ ghế</h2>
              <p className="mt-1 mb-6 max-w-sm text-sm text-gray-500">
                {bookingCode
                  ? `Đơn hàng ${bookingCode} đã bị hủy và ghế đã được trả lại. Vui lòng chọn lại ghế để tiếp tục đặt vé.`
                  : 'Phiên giữ ghế đã hết hạn và ghế đã được trả lại. Vui lòng chọn lại ghế để tiếp tục đặt vé.'}
              </p>
              <Link to="../seats" className={cn(PRIMARY_BUTTON, 'max-w-xs')}>
                Chọn lại ghế
              </Link>
            </div>
          ) : failed ? (
            <div role="alert" className="flex flex-col items-center py-8 text-center">
              <CircleX className="mb-3 h-12 w-12 text-red-600" aria-hidden />
              <h2 className="text-lg font-bold text-gray-900">Thanh toán không thành công</h2>
              <p className="mt-1 mb-6 max-w-sm text-sm text-gray-500">
                Giao dịch chưa bị trừ tiền. Ghế vẫn được giữ trong thời gian còn lại, bạn có thể thử
                lại hoặc chọn phương thức khác.
              </p>
              <button type="button" onClick={onRetry} className={cn(PRIMARY_BUTTON, 'max-w-xs')}>
                Thử lại
              </button>
              <button
                type="button"
                onClick={onCancel}
                disabled={isPending}
                className="mt-3 text-sm text-gray-500 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Hủy giao dịch
              </button>
            </div>
          ) : (
            <>
              <h2 className="text-lg font-bold text-gray-900">Chọn phương thức thanh toán</h2>
              <p className="mt-0.5 mb-5 text-sm text-gray-500">Chọn một phương thức để tiếp tục.</p>

              <fieldset disabled={isPending} className="flex flex-col gap-3">
                <legend className="sr-only">Phương thức thanh toán</legend>
                {METHODS.map((m) => {
                  const active = method === m.id;
                  return (
                    <label
                      key={m.id}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-4 md:gap-4 md:px-5',
                        active ? 'border-purple-500 bg-purple-50' : 'border-gray-200',
                      )}
                    >
                      <input
                        type="radio"
                        name="payment-method"
                        checked={active}
                        onChange={() => setMethod(m.id)}
                        className="h-5 w-5 shrink-0 accent-purple-600"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-gray-900">{m.title}</p>
                        <p className="mt-0.5 text-sm text-gray-500">{m.desc}</p>
                      </div>
                      <img
                        src={m.icon}
                        alt=""
                        className="h-10 w-10 shrink-0 object-contain"
                        draggable={false}
                      />
                    </label>
                  );
                })}
              </fieldset>

              <button
                type="button"
                onClick={() => onPay(method)}
                disabled={isPending}
                aria-busy={isPending}
                className={cn(PRIMARY_BUTTON, 'mt-6')}
              >
                {isPending ? 'Đang xử lý…' : cta} <span aria-hidden>→</span>
              </button>
              <button
                type="button"
                onClick={onCancel}
                disabled={isPending}
                className="mt-3 w-full text-sm text-gray-500 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Hủy giao dịch
              </button>
            </>
          )}
        </div>

        <div className="overflow-hidden rounded-xl bg-white shadow-sm lg:w-96 lg:shrink-0">
          <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-4 py-4 md:px-6">
            <h2 className="text-lg font-bold text-gray-900">Thông tin đơn hàng</h2>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-gray-500" aria-hidden />
              <div>
                <p className="text-[11px] leading-tight text-gray-500">Thời gian còn lại</p>
                <p
                  role="timer"
                  className={cn(
                    'font-mono font-semibold tabular-nums',
                    secondsLeft < 60 ? 'text-red-600' : 'text-gray-900',
                  )}
                >
                  {label}
                </p>
              </div>
            </div>
          </div>

          <div className="px-4 py-5 md:px-6">
            <p className="text-sm text-gray-500">Đơn vị thanh toán</p>
            <p className="mt-0.5 font-bold text-gray-900">AURA CINEMA</p>

            <p className="mt-4 text-sm text-gray-500">Mã đơn hàng</p>
            {bookingCode ? (
              <div className="mt-0.5 flex items-center gap-2">
                <span className="text-gray-900 tabular-nums">{bookingCode}</span>
                <button
                  type="button"
                  aria-label="Sao chép mã đơn hàng"
                  onClick={() => navigator.clipboard?.writeText(bookingCode)}
                  className="text-gray-500 hover:text-purple-700"
                >
                  <Copy className="h-4 w-4" aria-hidden />
                </button>
              </div>
            ) : (
              <p className="mt-0.5 text-sm text-gray-500">Được tạo khi xác nhận thanh toán</p>
            )}

            <div className="my-5 border-t border-gray-200" />

            <div className="mb-3 flex justify-between text-sm">
              <span className="text-gray-700">Vé xem phim</span>
              <span className="text-gray-900 tabular-nums">{formatVnd(summary.ticketTotal)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-700">Bắp nước</span>
              <span className="text-gray-900 tabular-nums">{formatVnd(summary.comboTotal)}</span>
            </div>

            <div className="my-5 border-t border-gray-200" />

            <div className="flex items-baseline justify-between">
              <span className="text-gray-700">Số tiền thanh toán</span>
              <span className="text-2xl font-extrabold text-gray-900 tabular-nums">
                {formatVnd(summary.total)}
              </span>
            </div>

            <div className="my-5 border-t border-gray-200" />

            <p className="text-sm text-gray-500">
              Vé được gửi qua email sau khi thanh toán thành công.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-center gap-2 text-sm text-gray-600">
        Giải pháp thanh toán được cung cấp bởi
        <img src="/payment/sepay.webp" alt="SePay" className="h-12 object-contain" />
      </div>
    </>
  );
}

async function pollConfirmedBooking(
  bookingCode: string,
  opts: {
    isAuthenticated: boolean;
    guestManageToken?: string | null;
    showtimeMeta?: ShowtimeSummaryMeta;
  },
): Promise<CustomerBooking | null> {
  const maxAttempts = 6;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      if (opts.isAuthenticated) {
        const apiBooking = await authApi.getMyBookingDetail(bookingCode);
        if (apiBooking.status === 'confirmed' || apiBooking.status === 'checked_in') {
          return toCustomerBooking(apiBooking, opts.showtimeMeta);
        }
      } else {
        const guestRes = await catalogApi.lookupGuestBooking({
          bookingCode,
          ...(opts.guestManageToken ? { guestManageToken: opts.guestManageToken } : {}),
        });
        if (guestRes.status === 'confirmed') {
          return toGuestBooking(guestRes, opts.showtimeMeta);
        }
      }
    } catch {
      // Transient lookup/poll error: retry until maxAttempts
    }
    if (attempt < maxAttempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  return null;
}

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const demo = params.get('demo'); // 'fail' | 'timeout' to review the error states
  const { user } = useAuth();
  const { state, dispatch } = useBooking();
  const createBookingMutation = useCreateBookingMutation();
  const releaseHoldMutation = useReleaseHoldMutation(showtimeId);
  const [failed, setFailed] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [expiredByServer, setExpiredByServer] = useState(false);
  const persistedPending = state.pendingBooking;
  const pendingSession: PendingPaymentSession | null =
    persistedPending &&
    persistedPending.bookingCode &&
    persistedPending.paymentUrl &&
    persistedPending.paymentCheckoutToken
      ? {
          bookingCode: persistedPending.bookingCode,
          paymentUrl: persistedPending.paymentUrl,
          paymentCheckoutToken: persistedPending.paymentCheckoutToken,
          guestManageToken: persistedPending.guestManageToken ?? null,
        }
      : null;
  const showtimeQuery = useShowtimeDetailQuery(showtimeId);
  const showtime = showtimeQuery.data;
  const movieQuery = useMovieDetailQuery(showtime?.movieId ?? '');
  const summary = summarizeOrder(state);

  const handlePay = async (method: Method) => {
    if (isPending) return;
    if (demo === 'fail') {
      setFailed(true);
      return;
    }
    if (!showtime || !state.guestContact || (!state.holdId && !pendingSession)) return;

    setIsPending(true);
    setFailed(false);
    try {
      let session = pendingSession;
      if (!session) {
        if (!state.holdId) return;
        const concessions = Object.values(state.selectedCombos)
          .filter((c) => c.quantity > 0 && UUID_REGEX.test(c.comboId))
          .map((c) => ({ concessionItemId: c.comboId, quantity: c.quantity }));

        const res = await createBookingMutation.mutateAsync({
          showtimeId,
          holdToken: state.holdId,
          customerName: state.guestContact.fullName,
          customerEmail: state.guestContact.email,
          customerPhone: state.guestContact.phone,
          concessions: concessions.length > 0 ? concessions : undefined,
          paymentProvider: METHOD_TO_PROVIDER[method],
        });

        if (!res.bookingCode || !res.paymentUrl || !res.paymentCheckoutToken) {
          setFailed(true);
          return;
        }

        session = {
          bookingCode: res.bookingCode,
          paymentUrl: res.paymentUrl,
          paymentCheckoutToken: res.paymentCheckoutToken,
          guestManageToken: res.guestManageToken ?? null,
        };
        dispatch({ type: 'SET_PENDING_BOOKING', pendingBooking: session });
      }

      const checkoutRes = await bookingApi.completePaymentCheckout(
        session.paymentUrl,
        session.paymentCheckoutToken,
        'SUCCESS',
      );
      if (checkoutRes.status !== 'SUCCESS') {
        dispatch({ type: 'SET_PENDING_BOOKING', pendingBooking: null });
        setFailed(true);
        return;
      }

      const confirmedBooking = await pollConfirmedBooking(session.bookingCode, {
        isAuthenticated: Boolean(user),
        guestManageToken: session.guestManageToken,
        showtimeMeta: {
          movieTitle: movieQuery.data?.title,
          cinemaName: showtime.cinemaName,
          screenName: showtime.screenName,
          startsAt: showtime.startsAt,
        },
      });

      if (!confirmedBooking) {
        setFailed(true);
        return;
      }

      const tokenQuery = session.guestManageToken
        ? `?token=${encodeURIComponent(session.guestManageToken)}`
        : '';
      clearPersistedBookingState(showtimeId);
      // leaving the booking route unmounts BookingProvider, which clears the cart; no RESET needed
      navigate(`/bookings/result/${session.bookingCode}${tokenQuery}`, {
        state: {
          booking: confirmedBooking,
          email: state.guestContact.email,
          showtimeId,
          guestManageToken: session.guestManageToken,
        },
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'SEAT_HOLD_EXPIRED') {
        setExpiredByServer(true);
      } else {
        setFailed(true);
      }
    } finally {
      setIsPending(false);
    }
  };

  const handleCancel = async () => {
    if (isPending || !showtime) return;
    setIsPending(true);
    try {
      if (pendingSession) {
        await bookingApi
          .completePaymentCheckout(
            pendingSession.paymentUrl,
            pendingSession.paymentCheckoutToken,
            'CANCELLED',
          )
          .catch(() => undefined);
      } else if (state.holdId) {
        await releaseHoldMutation.mutateAsync(state.holdId).catch(() => undefined);
      }
    } finally {
      setIsPending(false);
      clearPersistedBookingState(showtimeId);
      navigate(`/movies/${showtime.movieId}`);
    }
  };

  if (!state.guestContact || (!state.holdId && !pendingSession))
    return <Navigate to="../checkout" replace />;
  if (!showtime || !state.holdExpiresAt) return null;

  return (
    <PaymentView
      bookingCode={pendingSession?.bookingCode ?? null}
      summary={summary}
      holdExpiresAt={state.holdExpiresAt}
      failed={failed}
      timedOut={demo === 'timeout' || expiredByServer}
      isPending={isPending}
      onPay={(method) => void handlePay(method)}
      onRetry={() => setFailed(false)}
      onCancel={() => void handleCancel()}
    />
  );
}
