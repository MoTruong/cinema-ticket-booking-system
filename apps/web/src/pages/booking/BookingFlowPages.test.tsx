// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/booking-context';
import type { GuestContact } from '@/contexts/booking-reducer';
import { bookingApi } from '@/lib/booking-api';
import { catalogApi } from '@/lib/catalog-api';
import { BookingResultView } from './BookingResultPage';
import { Component as CheckoutPage } from './CheckoutPage';
import { Component as PaymentPage } from './PaymentPage';

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: null }),
}));

const SHOWTIME_ID = '11111111-1111-4111-8111-111111111111';
const MOVIE_ID = '22222222-2222-4222-8222-222222222222';
const CINEMA_ID = '33333333-3333-4333-8333-333333333333';
const COMBO_ID = '44444444-4444-4444-8444-444444444444';
const HOLD_TOKEN = '55555555-5555-4555-8555-555555555555';

const FUTURE_EXPIRY = new Date(Date.now() + 10 * 60_000).toISOString();

const MOCK_SHOWTIME = {
  id: SHOWTIME_ID,
  movieId: MOVIE_ID,
  movieTitle: 'Hành Trình Ngân Hà',
  cinemaId: CINEMA_ID,
  cinemaName: 'AURA Làng Đại Học',
  screenId: '66666666-6666-4666-8666-666666666666',
  screenName: 'Phòng 01',
  format: '2D' as const,
  startsAt: '2026-12-30T12:30:00.000Z',
  endsAt: '2026-12-30T14:30:00.000Z',
  status: 'on_sale' as const,
};

const MOCK_MOVIE = {
  id: MOVIE_ID,
  title: 'Hành Trình Ngân Hà',
  ageRating: 'T13' as const,
  durationMinutes: 120,
  posterUrl: 'https://example.com/poster.jpg',
  subtitle: 'Phụ đề',
  genres: ['Sci-Fi'],
  status: 'now_showing' as const,
};

const GUEST_CONTACT: GuestContact = {
  fullName: 'Nguyen Van A',
  email: 'guest@example.com',
  phone: '0901234567',
};

function BookingSeeder({
  guestContact,
  withCombo,
  children,
}: {
  guestContact?: GuestContact;
  withCombo?: boolean;
  children: ReactNode;
}) {
  const { dispatch } = useBooking();
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    dispatch({ type: 'INIT_SHOWTIME', showtimeId: SHOWTIME_ID });
    dispatch({
      type: 'TOGGLE_SEAT',
      seat: {
        seatId: '77777777-7777-4777-8777-777777777777',
        code: 'E5',
        type: 'standard',
        unitPrice: 75000,
      },
    });
    dispatch({ type: 'SEATS_HELD', holdId: HOLD_TOKEN, holdExpiresAt: FUTURE_EXPIRY });
    if (withCombo) {
      dispatch({
        type: 'SET_COMBO_QUANTITY',
        combo: { comboId: COMBO_ID, name: 'Combo Solo', unitPrice: 65000, quantity: 1 },
      });
    }
    if (guestContact) {
      dispatch({ type: 'SET_GUEST_CONTACT', contact: guestContact });
    }
    setSeeded(true);
  }, [dispatch, guestContact, withCombo]);

  return seeded ? children : null;
}

function ResultProbe() {
  const { bookingCode } = useParams();
  return <div data-testid="result-page">Result {bookingCode}</div>;
}

function MovieProbe() {
  const { movieId } = useParams();
  return <div data-testid="movie-page">Movie {movieId}</div>;
}

function renderBookingFlow(
  initialEntry: string,
  options: { guestContact?: GuestContact; withCombo?: boolean } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/booking/:showtimeId/*"
            element={
              <BookingProvider>
                <BookingSeeder guestContact={options.guestContact} withCombo={options.withCombo}>
                  <Routes>
                    <Route path="checkout" element={<CheckoutPage />} />
                    <Route path="payment" element={<PaymentPage />} />
                  </Routes>
                </BookingSeeder>
              </BookingProvider>
            }
          />
          <Route path="/bookings/result/:bookingCode" element={<ResultProbe />} />
          <Route path="/movies/:movieId" element={<MovieProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Booking flow (Checkout -> Payment)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.spyOn(catalogApi, 'getShowtimeDetail').mockResolvedValue(MOCK_SHOWTIME as never);
    vi.spyOn(catalogApi, 'getMovieDetail').mockResolvedValue(MOCK_MOVIE as never);
    vi.spyOn(bookingApi, 'getConcessions').mockResolvedValue([
      { id: COMBO_ID, name: 'Combo Solo', priceVnd: 65000, isActive: true },
    ]);
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('Checkout saves guestContact and navigates to payment without calling createBooking', async () => {
    const createBookingSpy = vi.spyOn(bookingApi, 'createBooking');
    renderBookingFlow(`/booking/${SHOWTIME_ID}/checkout`, { withCombo: true });

    fireEvent.change(await screen.findByLabelText(/Họ và tên/), {
      target: { value: GUEST_CONTACT.fullName },
    });
    fireEvent.change(screen.getByLabelText(/Số điện thoại/), {
      target: { value: GUEST_CONTACT.phone },
    });
    fireEvent.change(screen.getByLabelText(/Email/), {
      target: { value: GUEST_CONTACT.email },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục thanh toán/ }));

    expect(await screen.findByText('Chọn phương thức thanh toán')).toBeTruthy();
    expect(screen.getByText('Được tạo khi xác nhận thanh toán')).toBeTruthy();
    expect(createBookingSpy).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: /Thẻ tín dụng \/ Ghi nợ/,
      cta: /Tiếp tục với thẻ/,
      expectedProvider: 'mock_card',
    },
    {
      label: /Thẻ ATM \/ Tài khoản ngân hàng/,
      cta: /Tiếp tục với ngân hàng/,
      expectedProvider: 'mock_vnpay',
    },
    {
      label: null,
      cta: /Tiếp tục với mã QR/,
      expectedProvider: 'mock_gateway',
    },
  ])(
    'Payment defers booking creation until confirm and sends paymentProvider=$expectedProvider',
    async ({ label, cta, expectedProvider }) => {
      const createBookingSpy = vi.spyOn(bookingApi, 'createBooking').mockResolvedValue({
        bookingCode: 'CNM-TEST01',
        status: 'pending_payment',
        totalAmountVnd: 140000,
        paymentUrl: 'http://localhost:3001/payments/sessions/p1/checkout',
        paymentCheckoutToken: 'chk_1234567890abcdef',
        guestManageToken: 'gst_1234567890abcdef',
      });
      const checkoutSpy = vi.spyOn(bookingApi, 'completePaymentCheckout').mockResolvedValue({
        paymentId: 'p1',
        bookingCode: 'CNM-TEST01',
        status: 'SUCCESS',
        webhookDelivered: true,
      });
      vi.spyOn(catalogApi, 'lookupGuestBooking').mockResolvedValue({
        bookingCode: 'CNM-TEST01',
        showtimeId: SHOWTIME_ID,
        cinemaId: CINEMA_ID,
        status: 'confirmed',
        maskedCustomerName: 'N***** V** A',
        maskedCustomerEmail: 'gu***@example.com',
        maskedCustomerPhone: '090***4567',
        seatsTotalVnd: 75000,
        concessionsTotalVnd: 65000,
        totalAmountVnd: 140000,
        confirmedAt: new Date().toISOString(),
        canManage: true,
        seats: [],
        concessions: [],
      } as never);

      renderBookingFlow(`/booking/${SHOWTIME_ID}/payment`, {
        guestContact: GUEST_CONTACT,
        withCombo: true,
      });

      expect(await screen.findByText('Được tạo khi xác nhận thanh toán')).toBeTruthy();
      expect(createBookingSpy).not.toHaveBeenCalled();

      if (label) {
        fireEvent.click(screen.getByRole('radio', { name: label }));
      }
      fireEvent.click(screen.getByRole('button', { name: cta }));

      await waitFor(() => {
        expect(screen.getByTestId('result-page').textContent).toBe('Result CNM-TEST01');
      });

      expect(createBookingSpy).toHaveBeenCalledTimes(1);
      expect(createBookingSpy).toHaveBeenCalledWith({
        showtimeId: SHOWTIME_ID,
        holdToken: HOLD_TOKEN,
        customerName: GUEST_CONTACT.fullName,
        customerEmail: GUEST_CONTACT.email,
        customerPhone: GUEST_CONTACT.phone,
        concessions: [{ concessionItemId: COMBO_ID, quantity: 1 }],
        paymentProvider: expectedProvider,
      });
      expect(checkoutSpy).toHaveBeenCalledWith(
        'http://localhost:3001/payments/sessions/p1/checkout',
        'chk_1234567890abcdef',
        'SUCCESS',
      );
    },
  );

  it('releases the seat hold when cancelling before booking creation', async () => {
    const createBookingSpy = vi.spyOn(bookingApi, 'createBooking');
    const releaseHoldSpy = vi.spyOn(bookingApi, 'releaseHold').mockResolvedValue(undefined);

    renderBookingFlow(`/booking/${SHOWTIME_ID}/payment`, { guestContact: GUEST_CONTACT });

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy giao dịch' }));

    await waitFor(() => {
      expect(screen.getByTestId('movie-page').textContent).toBe(`Movie ${MOVIE_ID}`);
    });
    expect(releaseHoldSpy).toHaveBeenCalledWith(HOLD_TOKEN);
    expect(createBookingSpy).not.toHaveBeenCalled();
  });

  it('reuses pending session on retry after transient checkout failure', async () => {
    const createBookingSpy = vi.spyOn(bookingApi, 'createBooking').mockResolvedValue({
      bookingCode: 'CNM-RETRY1',
      status: 'pending_payment',
      totalAmountVnd: 75000,
      paymentUrl: 'http://localhost:3001/payments/sessions/p2/checkout',
      paymentCheckoutToken: 'chk_retry_token_1234',
      guestManageToken: 'gst_retry_token_1234',
    });
    const checkoutSpy = vi
      .spyOn(bookingApi, 'completePaymentCheckout')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({
        paymentId: 'p2',
        bookingCode: 'CNM-RETRY1',
        status: 'SUCCESS',
        webhookDelivered: true,
      });
    vi.spyOn(catalogApi, 'lookupGuestBooking').mockResolvedValue({
      bookingCode: 'CNM-RETRY1',
      showtimeId: SHOWTIME_ID,
      cinemaId: CINEMA_ID,
      status: 'confirmed',
      maskedCustomerName: 'N***** V** A',
      maskedCustomerEmail: 'gu***@example.com',
      maskedCustomerPhone: '090***4567',
      seatsTotalVnd: 75000,
      concessionsTotalVnd: 0,
      totalAmountVnd: 75000,
      confirmedAt: new Date().toISOString(),
      canManage: true,
      seats: [],
      concessions: [],
    } as never);

    renderBookingFlow(`/booking/${SHOWTIME_ID}/payment`, { guestContact: GUEST_CONTACT });

    fireEvent.click(await screen.findByRole('button', { name: /Tiếp tục với mã QR/ }));
    expect(await screen.findByText('Thanh toán không thành công')).toBeTruthy();
    expect(screen.getByText('CNM-RETRY1')).toBeTruthy();
    expect(createBookingSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục với mã QR/ }));

    await waitFor(() => {
      expect(screen.getByTestId('result-page').textContent).toBe('Result CNM-RETRY1');
    });
    expect(createBookingSpy).toHaveBeenCalledTimes(1);
    expect(checkoutSpy).toHaveBeenCalledTimes(2);
    expect(window.sessionStorage.getItem(`ctbs.booking:${SHOWTIME_ID}`)).toBeNull();
  });

  it('cancels the pending payment session when cancelling from the failure state', async () => {
    const createBookingSpy = vi.spyOn(bookingApi, 'createBooking').mockResolvedValue({
      bookingCode: 'CNM-CANCEL1',
      status: 'pending_payment',
      totalAmountVnd: 75000,
      paymentUrl: 'http://localhost:3001/payments/sessions/p3/checkout',
      paymentCheckoutToken: 'chk_cancel_token_1234',
      guestManageToken: 'gst_cancel_token_1234',
    });
    const checkoutSpy = vi
      .spyOn(bookingApi, 'completePaymentCheckout')
      .mockRejectedValueOnce(new Error('Temporary outage'))
      .mockResolvedValueOnce({
        paymentId: 'p3',
        bookingCode: 'CNM-CANCEL1',
        status: 'CANCELLED',
        webhookDelivered: true,
      });
    const releaseHoldSpy = vi.spyOn(bookingApi, 'releaseHold');

    renderBookingFlow(`/booking/${SHOWTIME_ID}/payment`, { guestContact: GUEST_CONTACT });

    fireEvent.click(await screen.findByRole('button', { name: /Tiếp tục với mã QR/ }));
    expect(await screen.findByText('Thanh toán không thành công')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Hủy giao dịch' }));

    await waitFor(() => {
      expect(screen.getByTestId('movie-page').textContent).toBe(`Movie ${MOVIE_ID}`);
    });
    expect(createBookingSpy).toHaveBeenCalledTimes(1);
    expect(releaseHoldSpy).not.toHaveBeenCalled();
    expect(checkoutSpy).toHaveBeenLastCalledWith(
      'http://localhost:3001/payments/sessions/p3/checkout',
      'chk_cancel_token_1234',
      'CANCELLED',
    );
    expect(window.sessionStorage.getItem(`ctbs.booking:${SHOWTIME_ID}`)).toBeNull();
  });

  it('renders refunded and cancelled headings without QR codes in BookingResultView', () => {
    const baseBooking = {
      id: 'bk-1',
      bookingCode: 'CNM-REFUND1',
      showtimeId: SHOWTIME_ID,
      movieTitle: 'Hành Trình Ngân Hà',
      cinemaName: 'AURA Làng Đại Học',
      roomName: 'Phòng 01',
      startsAt: '2026-12-30T12:30:00.000Z',
      seats: [
        {
          seatCode: 'A1',
          seatType: 'standard' as const,
          unitPriceVnd: 75000,
          ticketQrCode: 'TKT-SHOULD-BE-HIDDEN',
        },
      ],
      concessions: [],
      seatsTotalVnd: 75000,
      concessionsTotalVnd: 0,
      totalAmountVnd: 75000,
      createdAt: '2026-12-28T10:00:00.000Z',
      confirmedAt: '2026-12-28T10:01:00.000Z',
    };

    render(
      <MemoryRouter>
        <BookingResultView booking={{ ...baseBooking, status: 'refunded' }} movie={undefined} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Đơn hàng đã hủy & hoàn tiền' })).toBeTruthy();
    expect(screen.queryByText('Đang chờ thanh toán')).toBeNull();
    expect(screen.queryByText('TKT-SHOULD-BE-HIDDEN')).toBeNull();

    cleanup();

    render(
      <MemoryRouter>
        <BookingResultView booking={{ ...baseBooking, status: 'cancelled' }} movie={undefined} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Đơn hàng đã hủy' })).toBeTruthy();
    expect(screen.queryByText('TKT-SHOULD-BE-HIDDEN')).toBeNull();
  });
});
