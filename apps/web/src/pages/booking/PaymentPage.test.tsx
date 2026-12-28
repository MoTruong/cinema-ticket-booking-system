// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/auth-context';
import type { BookingState } from '@/contexts/booking-reducer';
import { apiClient } from '@/lib/api-client';
import { resetAuthSessionForTests } from '@/lib/auth-session';
import { bookingApi } from '@/lib/booking-api';
import { catalogApi } from '@/lib/catalog-api';
import { queryClient } from '@/lib/query-client';
import { routes } from '@/routes/router';

const SHOWTIME_ID = '77777777-7777-4777-8777-777777777704';
const MOVIE_ID = '88888888-8888-4888-8888-888888888801';

describe('PaymentPage reload persistence (#66)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    resetAuthSessionForTests();
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });

    vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
      if (path === `/showtimes/${SHOWTIME_ID}`) {
        return {
          id: SHOWTIME_ID,
          movieId: MOVIE_ID,
          cinemaId: 'cin-1',
          cinemaName: 'AURA Tân Phú',
          screenName: 'Phòng 01',
          format: '3D',
          startsAt: '2026-12-27T05:30:00.000Z',
          status: 'on_sale',
          basePrice: 120000,
        } as never;
      }
      if (path === `/movies/${MOVIE_ID}`) {
        return {
          id: MOVIE_ID,
          title: 'Bắt Cá Ba Tay',
          ageRating: 'T16',
          subtitle: 'Phụ đề Việt',
          posterUrl: null,
        } as never;
      }
      if (path.includes('/seats')) {
        return { showtimeId: SHOWTIME_ID, seats: [] } as never;
      }
      return {} as never;
    });
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
  });

  it('keeps user on PaymentPage after F5 reload when booking state is persisted in sessionStorage', async () => {
    const persisted: BookingState = {
      showtimeId: SHOWTIME_ID,
      selectedSeats: [{ seatId: 'seat-b2', code: 'B2', type: 'standard', unitPrice: 120000 }],
      holdId: 'hold-1',
      holdExpiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      selectedCombos: {},
      guestContact: { fullName: 'Nguyễn Văn A', email: 'a@example.com', phone: '0901234567' },
      pendingBooking: {
        bookingCode: 'CNM-RELOAD1',
        paymentUrl: 'https://pay.local/checkout',
        paymentCheckoutToken: 'tok-reload',
        guestManageToken: 'guest-tok',
      },
    };
    window.sessionStorage.setItem(`ctbs.booking:${SHOWTIME_ID}`, JSON.stringify(persisted));

    const memoryRouter = createMemoryRouter(routes, {
      initialEntries: [`/booking/${SHOWTIME_ID}/payment`],
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={memoryRouter} />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('CNM-RELOAD1')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Thanh toán' })).toBeTruthy();
    expect(memoryRouter.state.location.pathname).toBe(`/booking/${SHOWTIME_ID}/payment`);

    vi.spyOn(bookingApi, 'completePaymentCheckout').mockResolvedValueOnce({
      status: 'SUCCESS',
    } as never);
    vi.spyOn(catalogApi, 'lookupGuestBooking').mockResolvedValueOnce({
      id: 'bk-1',
      bookingCode: 'CNM-RELOAD1',
      status: 'confirmed',
      totalAmount: 120000,
      paymentMethod: 'qr',
      paymentStatus: 'paid',
      tickets: [],
      concessions: [],
      createdAt: new Date().toISOString(),
      canManage: true,
    } as never);

    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục với mã QR/i }));

    await waitFor(() => {
      expect(memoryRouter.state.location.pathname).toBe('/bookings/result/CNM-RELOAD1');
    });
    expect(window.sessionStorage.getItem(`ctbs.booking:${SHOWTIME_ID}`)).toBeNull();
  });

  it('redirects to seats step when opening /payment with no persisted booking state', async () => {
    const memoryRouter = createMemoryRouter(routes, {
      initialEntries: [`/booking/${SHOWTIME_ID}/payment`],
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={memoryRouter} />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Chọn ghế' })).toBeTruthy();
    expect(memoryRouter.state.location.pathname).toBe(`/booking/${SHOWTIME_ID}/seats`);
  });
});
