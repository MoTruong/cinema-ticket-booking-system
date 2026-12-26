// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authApi } from '@/lib/auth-api';
import { bookingApi } from '@/lib/booking-api';
import { catalogApi } from '@/lib/catalog-api';
import { Component as PaymentPage } from './PaymentPage';

vi.mock('@/contexts/auth-context', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('@/contexts/booking-context', () => ({
  useBooking: () => ({
    state: {
      selectedSeats: [
        {
          id: 'seat-a6',
          code: 'A6',
          type: 'standard',
          unitPrice: 95000,
        },
      ],
      combos: [],
      selectedCombos: {},
      holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      guestContact: { name: 'Guest', email: 'guest@example.com', phone: '0901234567' },
    },
  }),
}));

function renderPaymentPage() {
  vi.spyOn(catalogApi, 'getShowtimeDetail').mockResolvedValue({
    id: 'st-1',
    movieId: 'mov-1',
    cinemaId: 'cin-1',
    cinemaName: 'Aura Q1',
    screenName: 'Phòng 01',
    format: '2D',
    startsAt: '2026-12-28T12:00:00.000Z',
    minPriceVnd: 95000,
  });
  vi.spyOn(catalogApi, 'getMovieDetail').mockResolvedValue({
    id: 'mov-1',
    title: 'Zootopia 2',
    synopsis: null,
    durationMinutes: 115,
    releaseDate: '2026-12-26',
    ageRating: 'P',
    subtitle: 'Phụ đề Việt',
    director: null,
    castMembers: null,
    posterUrl: null,
    status: 'now_showing',
    genres: [],
  });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/booking/st-1/payment',
            state: {
              bookingCode: 'CNM-TESTA601',
              paymentUrl: 'http://localhost:3001/payments/sessions/p1/checkout',
              paymentCheckoutToken: 'chk_1234567890abcdef',
              guestManageToken: 'gst_1234567890abcdef',
            },
          },
        ]}
      >
        <Routes>
          <Route
            path="/booking/:showtimeId/payment"
            element={<PaymentPage pollIntervalMs={0} pollMaxAttempts={2} />}
          />
          <Route path="/movies/:movieId" element={<p>Movie Detail Page</p>} />
          <Route path="/bookings/result/:bookingCode" element={<p>Booking Result Page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PaymentPage cancel flow [S3-23]', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('calls completePaymentCheckout with CANCELLED, waits for cancelled webhook status, and leaves flow', async () => {
    const completeSpy = vi.spyOn(bookingApi, 'completePaymentCheckout').mockResolvedValueOnce({
      paymentId: 'p1',
      bookingCode: 'CNM-TESTA601',
      status: 'CANCELLED',
      webhookDelivered: true,
    });

    const lookupSpy = vi
      .spyOn(catalogApi, 'lookupGuestBooking')
      .mockResolvedValueOnce({
        bookingCode: 'CNM-TESTA601',
        status: 'pending_payment',
        totalAmountVnd: 95000,
      })
      .mockResolvedValueOnce({
        bookingCode: 'CNM-TESTA601',
        status: 'cancelled',
        totalAmountVnd: 95000,
      });

    renderPaymentPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy giao dịch' }));

    expect(await screen.findByText('Movie Detail Page')).toBeTruthy();
    expect(completeSpy).toHaveBeenCalledWith(
      'http://localhost:3001/payments/sessions/p1/checkout',
      'chk_1234567890abcdef',
      'CANCELLED',
    );
    expect(lookupSpy).toHaveBeenCalledTimes(2);
  });

  it('shows processing state and lets user re-check when webhook confirmation is slow', async () => {
    const completeSpy = vi.spyOn(bookingApi, 'completePaymentCheckout').mockResolvedValueOnce({
      paymentId: 'p1',
      bookingCode: 'CNM-TESTA601',
      status: 'CANCELLED',
      webhookDelivered: false,
    });

    const lookupSpy = vi
      .spyOn(catalogApi, 'lookupGuestBooking')
      .mockResolvedValueOnce({
        bookingCode: 'CNM-TESTA601',
        status: 'pending_payment',
        totalAmountVnd: 95000,
      })
      .mockResolvedValueOnce({
        bookingCode: 'CNM-TESTA601',
        status: 'pending_payment',
        totalAmountVnd: 95000,
      })
      .mockResolvedValueOnce({
        bookingCode: 'CNM-TESTA601',
        status: 'cancelled',
        totalAmountVnd: 95000,
      });

    renderPaymentPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy giao dịch' }));

    expect(await screen.findByText('Đang xử lý hủy giao dịch')).toBeTruthy();
    expect(screen.queryByText('Movie Detail Page')).toBeNull();
    expect(completeSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
    expect(await screen.findByText('Movie Detail Page')).toBeTruthy();
    expect(completeSpy).toHaveBeenCalledTimes(1);
    expect(lookupSpy).toHaveBeenCalledTimes(3);
  });

  it('redirects to booking result instead of false cancel if payment already confirmed', async () => {
    vi.spyOn(bookingApi, 'completePaymentCheckout').mockRejectedValueOnce(
      new Error('Payment checkout failed (409)'),
    );
    vi.spyOn(authApi, 'getMyBookingDetail').mockRejectedValue(new Error('not used'));
    vi.spyOn(catalogApi, 'lookupGuestBooking').mockResolvedValueOnce({
      bookingCode: 'CNM-TESTA601',
      status: 'confirmed',
      totalAmountVnd: 95000,
    });

    renderPaymentPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy giao dịch' }));

    expect(await screen.findByText('Booking Result Page')).toBeTruthy();
  });
});
