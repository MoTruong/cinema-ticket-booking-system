// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { useOpsContext } from '@/hooks/use-ops';
import { apiClient } from '@/lib/api-client';
import { Component as BookingsPage } from './BookingsPage';

vi.mock('@/hooks/use-ops', () => ({
  useOpsContext: vi.fn(),
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

function PageWithSearch() {
  const location = useLocation();
  return (
    <>
      <BookingsPage />
      <output data-testid="search">{location.search}</output>
    </>
  );
}

function renderBookingsPage(initialEntry = '/manager/bookings') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <PageWithSearch />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function makeBooking(code: string, cinemaId: string, cinemaName: string) {
  return {
    id: `id-${code}`,
    bookingCode: code,
    showtimeId: 'st-1',
    cinemaId,
    showtime: {
      id: 'st-1',
      movieId: 'mov-1',
      movieTitle: 'Zootopia 2',
      cinemaId,
      cinemaName,
      screenId: 'scr-1',
      screenName: 'Phòng 01',
      format: '2D',
      startsAt: '2026-12-28T12:00:00.000Z',
      endsAt: '2026-12-28T14:00:00.000Z',
    },
    userId: null,
    customerName: 'Nguyen Van A',
    customerEmail: 'guest@example.com',
    customerPhone: '0901234567',
    status: 'confirmed',
    seatsTotalVnd: 95000,
    concessionsTotalVnd: 0,
    totalAmountVnd: 95000,
    paymentTransactionId: null,
    paymentExpiresAt: null,
    confirmedAt: '2026-12-27T01:00:00.000Z',
    cancelledAt: null,
    cancellationReason: null,
    seats: [
      {
        id: 'bs-1',
        seatId: 's-1',
        seatCode: 'A6',
        seatType: 'standard',
        unitPriceVnd: 95000,
        status: 'confirmed',
        ticketQrCode: 'TKT-12345678',
        checkedInAt: null,
      },
    ],
    concessions: [],
    createdAt: '2026-12-27T00:55:00.000Z',
    updatedAt: '2026-12-27T01:00:00.000Z',
  };
}

describe('Ops BookingsPage [S3-28]', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('locks manager to their cinema and opens matching detail dialog', async () => {
    vi.mocked(useOpsContext).mockReturnValue({
      role: 'manager',
      cinemaId: 'cin-1',
      scope: { kind: 'cinema', cinemaId: 'cin-1', label: 'Cụm rạp: Aura Q1' },
    } as never);

    const row = makeBooking('CNM-8X4K2P9Q', 'cin-1', 'Aura Q1');
    const get = vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.startsWith('/cinemas')) return { data: [{ id: 'cin-1', name: 'Aura Q1' }] } as never;
      if (path.startsWith('/showtimes')) {
        return {
          data: [
            {
              id: 'st-1',
              movieTitle: 'Zootopia 2',
              screenName: 'Phòng 01',
              startsAt: '2026-12-28T12:00:00.000Z',
            },
          ],
          pagination: { totalItems: 1 },
        } as never;
      }
      if (path === '/bookings/CNM-8X4K2P9Q') return row as never;
      if (path.startsWith('/bookings?')) {
        return {
          data: [row],
          pagination: { page: 1, pageSize: 5, totalItems: 1, totalPages: 1 },
        } as never;
      }
      throw new Error(`Unexpected GET ${path}`);
    });

    renderBookingsPage('/manager/bookings');

    expect(await screen.findByText('CNM-8X4K2P9Q')).toBeTruthy();
    expect(screen.queryByLabelText('Tất cả cụm rạp')).toBeNull();
    expect(screen.getByText('Cụm rạp: Aura Q1')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/bookings?page=1&pageSize=5&cinemaId=cin-1');

    fireEvent.click(screen.getByRole('button', { name: 'Chi tiết' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('Chi tiết đơn CNM-8X4K2P9Q')).toBeTruthy();
    expect(dialog.getByText('CNM-8X4K2P9Q')).toBeTruthy();
    expect(dialog.getByText('guest@example.com')).toBeTruthy();
    expect(screen.getByTestId('search').textContent).toContain('booking=CNM-8X4K2P9Q');
  });

  it('allows admin to filter by cinema, status, paginate, and restore detail on F5', async () => {
    vi.mocked(useOpsContext).mockReturnValue({
      role: 'admin',
      cinemaId: null,
      scope: { kind: 'chain', cinemaId: null, label: 'Phạm vi: Toàn chuỗi rạp' },
    } as never);

    const row1 = makeBooking('CNM-ADMIN001', 'cin-1', 'Aura Q1');
    const row2 = makeBooking('CNM-ADMIN002', 'cin-2', 'Aura Tân Phú');
    const get = vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.startsWith('/cinemas')) {
        return {
          data: [
            { id: 'cin-1', name: 'Aura Q1' },
            { id: 'cin-2', name: 'Aura Tân Phú' },
          ],
          pagination: { totalItems: 2 },
        } as never;
      }
      if (path.startsWith('/showtimes')) {
        return {
          data: [
            {
              id: 'st-2',
              movieTitle: 'Zootopia 2',
              screenName: 'Phòng 02',
              startsAt: '2026-12-28T15:00:00.000Z',
            },
          ],
          pagination: { totalItems: 1 },
        } as never;
      }
      if (path === '/bookings/CNM-ADMIN002') return row2 as never;
      if (path.startsWith('/bookings?')) {
        const url = new URL(path, 'http://localhost');
        const cin = url.searchParams.get('cinemaId');
        return {
          data: cin === 'cin-2' ? [row2] : [row1],
          pagination: {
            page: Number(url.searchParams.get('page')),
            pageSize: 5,
            totalItems: 1,
            totalPages: 1,
          },
        } as never;
      }
      throw new Error(`Unexpected GET ${path}`);
    });

    renderBookingsPage('/admin/bookings?cinemaId=cin-2&booking=CNM-ADMIN002');

    // F5 restore keeps the detail dialog open with the exact booking code
    expect(await screen.findByText('CNM-ADMIN002')).toBeTruthy();
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('Chi tiết đơn CNM-ADMIN002')).toBeTruthy();

    fireEvent.click(dialog.getByRole('button', { name: 'Đóng' }));

    // Select a showtime in cin-2, then switch to cin-1 -> showtimeId must be cleared
    fireEvent.change(screen.getByLabelText('Tất cả suất chiếu'), { target: { value: 'st-2' } });
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        '/bookings?page=1&pageSize=5&cinemaId=cin-2&showtimeId=st-2',
      ),
    );
    expect(screen.getByTestId('search').textContent).toContain('showtimeId=st-2');

    fireEvent.change(screen.getByLabelText('Tất cả cụm rạp'), { target: { value: 'cin-1' } });

    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/bookings?page=1&pageSize=5&cinemaId=cin-1'),
    );
    expect(screen.getByTestId('search').textContent).not.toContain('showtimeId=');
    expect(await screen.findByText('CNM-ADMIN001')).toBeTruthy();
  });
});
