import { CalendarDays, MapPin, Monitor, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { HoldTimerCard } from '@/components/booking/HoldTimerCard';
import { TWO_COLUMN } from '@/components/booking/layout';
import { AgeRatingBadge, MoviePoster } from '@/components/movie/MovieCard';
import { FormError, TextField, type FormProps } from '@/components/ui/form-field';
import { useAuth } from '@/contexts/auth-context';
import { useBooking } from '@/contexts/booking-context';
import type { GuestContact } from '@/contexts/booking-reducer';
import type { CatalogMovie, CatalogShowtime } from '@/data/catalog.mock';
import { useConcessionsQuery, useCreateBookingMutation } from '@/hooks/use-booking';
import { useMovieDetailQuery, useShowtimeDetailQuery } from '@/hooks/use-catalog';
import { useFormMutation } from '@/hooks/use-form-mutation';
import { formatVnd, formatVnShowtime } from '@/lib/format';
import { summarizeOrder } from '@/lib/order-summary';

const EDIT_LINK = 'ml-3 flex shrink-0 items-center gap-1 text-sm text-purple-700 hover:underline';

export interface ComboMeta {
  description?: string | null;
  imageUrl?: string | null;
}

export interface CheckoutViewProps extends FormProps<GuestContact> {
  movie: CatalogMovie;
  showtime: CatalogShowtime;
  summary: ReturnType<typeof summarizeOrder>;
  comboMetaById?: Record<string, ComboMeta>;
  holdExpiresAt: string;
  defaultContact: GuestContact | null;
  isAuthenticated?: boolean;
}

export function CheckoutView({
  movie,
  showtime,
  summary,
  comboMetaById,
  holdExpiresAt,
  defaultContact,
  isAuthenticated,
  onSubmit,
  isPending,
  errors,
  formError,
}: CheckoutViewProps) {
  const [agreed, setAgreed] = useState(false);
  const [promoNote, setPromoNote] = useState('');

  return (
    <form
      noValidate
      className={TWO_COLUMN}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({
          fullName: String(fd.get('fullName') ?? '').trim(),
          phone: String(fd.get('phone') ?? '').trim(),
          email: String(fd.get('email') ?? '').trim(),
        });
      }}
    >
      <div className="min-w-0 flex-1">
        <h1 className="sr-only">Xác nhận thông tin</h1>

        <fieldset disabled={isPending} className="mb-4 rounded-lg bg-white p-4 md:p-6">
          <legend className="float-left w-full text-base font-bold text-gray-900">
            Thông tin nhận vé
          </legend>
          <p className="clear-both mt-1 mb-5 pt-1 text-sm text-gray-500">
            Vé điện tử và mã QR sẽ được gửi đến email này.
          </p>
          <FormError>{formError}</FormError>
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField
              label="Họ và tên"
              name="fullName"
              autoComplete="name"
              placeholder="VD: Nguyễn Văn A"
              required
              defaultValue={defaultContact?.fullName}
              error={errors?.fullName}
            />
            <TextField
              label="Số điện thoại"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="VD: 0901234567"
              required
              defaultValue={defaultContact?.phone}
              error={errors?.phone}
            />
          </div>
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="VD: example@gmail.com"
            required
            readOnly={isAuthenticated}
            defaultValue={defaultContact?.email}
            error={errors?.email}
            className="mb-4"
          />
          {!isAuthenticated && (
            <p className="text-sm text-gray-500">
              Đặt vé không cần tài khoản.{' '}
              <Link to="?auth=login" className="text-purple-700 underline">
                Đăng nhập.
              </Link>
            </p>
          )}
        </fieldset>

        <section className="rounded-lg bg-white p-4 md:p-6">
          <h2 className="mb-4 text-base font-bold text-gray-900">Kiểm tra lựa chọn</h2>

          <div className="mb-4 flex gap-4">
            <div className="h-[126px] w-[90px] shrink-0 overflow-hidden rounded-lg">
              <MoviePoster movie={movie} className="h-full object-cover" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-base font-bold text-gray-900">{movie.title}</span>
                <AgeRatingBadge rating={movie.ageRating} className="shrink-0 text-[10px]" />
              </div>
              <div className="flex flex-col gap-2 text-sm text-gray-600">
                <div className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden />
                  <span>{showtime.cinemaName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden />
                  <span>{formatVnShowtime(showtime.startsAt)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Monitor className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden />
                  <span>
                    {showtime.screenName} · {showtime.format}
                    {movie.subtitle && ` · ${movie.subtitle}`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 py-4">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <span className="shrink-0 text-sm font-medium text-gray-700">Ghế của bạn</span>
              <div className="flex flex-wrap gap-1.5">
                {summary.seatCodes.map((code) => (
                  <span
                    key={code}
                    className="rounded bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-700"
                  >
                    {code}
                  </span>
                ))}
              </div>
              <span className="shrink-0 text-sm text-gray-500">| {summary.seatSummary}</span>
            </div>
            <Link to="../seats" className={EDIT_LINK}>
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Chỉnh sửa
              <span className="sr-only"> ghế</span>
            </Link>
          </div>

          {summary.combos.map((c, i) => {
            const meta = comboMetaById?.[c.comboId];
            return (
              <div
                key={c.comboId}
                className="flex items-center justify-between border-t border-gray-100 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {meta?.imageUrl && (
                    <img
                      src={meta.imageUrl}
                      alt=""
                      className="h-10 w-14 shrink-0 object-contain"
                      draggable={false}
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">
                      {c.name} × {c.quantity}
                    </p>
                    {meta?.description && (
                      <p className="text-xs text-gray-500">{meta.description}</p>
                    )}
                  </div>
                </div>
                {i === 0 && (
                  <Link to="../combos" className={EDIT_LINK}>
                    <Pencil className="h-3.5 w-3.5" aria-hidden /> Chỉnh sửa
                    <span className="sr-only"> bắp nước</span>
                  </Link>
                )}
              </div>
            );
          })}
        </section>
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-24 lg:w-80 lg:shrink-0">
        <section className="rounded-xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Tóm tắt đặt vé</h2>

          {summary.seatGroups.map((g) => (
            <div key={g.type} className="mb-2 flex items-center justify-between">
              <span className="text-sm text-gray-700">
                {g.count} vé {g.noun}
              </span>
              <span className="text-sm font-medium text-gray-900 tabular-nums">
                {formatVnd(g.amount)}
              </span>
            </div>
          ))}
          {summary.combos.map((c) => (
            <div key={c.comboId} className="mb-2 flex items-center justify-between">
              <span className="text-sm text-gray-700">
                {c.name} × {c.quantity}
              </span>
              <span className="text-sm font-medium text-gray-900 tabular-nums">
                {formatVnd(c.amount)}
              </span>
            </div>
          ))}

          <div className="mb-4 flex gap-2">
            <input
              type="text"
              placeholder="Nhập mã giảm giá"
              aria-label="Mã giảm giá"
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-green-500 focus:outline-none"
            />
            <button
              type="button"
              // shortcut: promo codes are not in the API yet; wire to a validate endpoint when one exists
              onClick={() => setPromoNote('Mã giảm giá chưa được hỗ trợ.')}
              className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 active:bg-emerald-800"
            >
              Áp dụng
            </button>
          </div>
          <p role="status" className="-mt-2 mb-2 text-xs text-gray-500">
            {promoNote}
          </p>

          <div className="my-4 border-t border-gray-200" />

          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-base font-bold text-gray-900">Tổng thanh toán</span>
            <span className="text-2xl font-extrabold text-gray-900 tabular-nums">
              {formatVnd(summary.total)}
            </span>
          </div>
          <p className="mb-5 text-xs text-gray-500">Đã bao gồm VAT</p>

          <label className="mb-5 flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-purple-600"
            />
            <span className="text-sm leading-snug text-gray-600">
              {/* new tab so the hold timer and filled-in contact stay on this page */}
              Tôi đồng ý với{' '}
              <Link
                to="/policies#dieu-khoan-dat-ve"
                target="_blank"
                className="text-purple-700 underline"
              >
                Điều khoản đặt vé
              </Link>{' '}
              và{' '}
              <Link
                to="/policies#chinh-sach-huy-ve"
                target="_blank"
                className="text-purple-700 underline"
              >
                Chính sách hủy vé
              </Link>
              .
            </span>
          </label>

          <button
            type="submit"
            disabled={!agreed || isPending}
            aria-busy={isPending}
            className="bg-brand hover:bg-brand-dark flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500"
          >
            Tiếp tục thanh toán <span aria-hidden>→</span>
          </button>
        </section>

        <HoldTimerCard expiresAt={holdExpiresAt} />
      </div>
    </form>
  );
}

const guestContactSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ và tên').max(150),
  email: z.string().trim().email('Email không đúng định dạng'),
  phone: z
    .string()
    .trim()
    .regex(/^(0|\+84)[0-9]{8,10}$/, 'Số điện thoại Việt Nam không hợp lệ'),
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { state, dispatch } = useBooking();
  const createBookingMutation = useCreateBookingMutation();

  const showtimeQuery = useShowtimeDetailQuery(showtimeId);
  const showtime = showtimeQuery.data;
  const movieQuery = useMovieDetailQuery(showtime?.movieId ?? '');
  const movie = movieQuery.data;
  const concessionsQuery = useConcessionsQuery(showtime?.cinemaId);

  const comboMetaById: Record<string, ComboMeta> = Object.fromEntries(
    (concessionsQuery.data ?? []).map((item) => [
      item.id,
      { description: item.description, imageUrl: item.imageUrl },
    ]),
  );

  const defaultContact: GuestContact | null =
    state.guestContact ??
    (user
      ? {
          fullName: user.fullName,
          email: user.email,
          phone: user.phone ?? '',
        }
      : null);

  const form = useFormMutation<
    GuestContact,
    Awaited<ReturnType<typeof createBookingMutation.mutateAsync>>
  >({
    schema: guestContactSchema,
    allowedFields: ['fullName', 'email', 'phone'],
    mutateAsync: async (contact) => {
      dispatch({ type: 'SET_GUEST_CONTACT', contact });
      const concessions = Object.values(state.selectedCombos)
        .filter((c) => c.quantity > 0 && UUID_REGEX.test(c.comboId))
        .map((c) => ({ concessionItemId: c.comboId, quantity: c.quantity }));

      return createBookingMutation.mutateAsync({
        showtimeId,
        holdToken: state.holdId ?? '',
        customerName: contact.fullName,
        customerEmail: contact.email,
        customerPhone: contact.phone,
        concessions: concessions.length > 0 ? concessions : undefined,
        paymentProvider: 'mock_gateway',
      });
    },
    onSuccess: (res) => {
      navigate('../payment', {
        state: {
          bookingCode: res.bookingCode,
          paymentUrl: res.paymentUrl,
          paymentCheckoutToken: res.paymentCheckoutToken,
          guestManageToken: res.guestManageToken ?? null,
        },
      });
    },
  });

  if (!showtime || !movie || !state.holdExpiresAt) return null;

  return (
    <CheckoutView
      movie={movie}
      showtime={showtime}
      summary={summarizeOrder(state)}
      comboMetaById={comboMetaById}
      holdExpiresAt={state.holdExpiresAt}
      defaultContact={defaultContact}
      isAuthenticated={Boolean(user)}
      onSubmit={(values) => void form.submit(values)}
      isPending={form.isPending}
      errors={form.errors}
      formError={form.formError}
    />
  );
}
