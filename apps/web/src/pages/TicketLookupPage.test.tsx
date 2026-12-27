// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { Component as TicketLookupPage } from './TicketLookupPage';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

function PageWithLocation() {
  const location = useLocation();
  return (
    <>
      <TicketLookupPage />
      <output data-testid="search">{location.search}</output>
    </>
  );
}

function renderLookup(initialEntry = '/tickets/lookup') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <PageWithLocation />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TicketLookupPage [S3-20]', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('normalizes CNM- code, avoids duplicate POST on URL sync, and hides QR without token', async () => {
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({
      bookingCode: 'CNM-8X4K2P9Q',
      showtimeId: '11111111-1111-4111-8111-111111111111',
      cinemaId: '22222222-2222-4222-8222-222222222222',
      status: 'confirmed',
      maskedCustomerName: 'N***** V** A',
      maskedCustomerEmail: 'gu***@example.com',
      maskedCustomerPhone: '090***4567',
      seatsTotalVnd: 95000,
      concessionsTotalVnd: 0,
      totalAmountVnd: 95000,
      confirmedAt: '2026-12-26T00:00:00.000Z',
      canManage: false,
      showtime: {
        movieTitle: 'Zootopia 2',
        cinemaName: 'Aura Q1',
        screenName: 'Phòng 01',
        startsAt: '2026-12-28T12:00:00.000Z',
      },
      seats: [
        {
          seatCode: 'E5',
          seatType: 'standard',
          unitPriceVnd: 95000,
          ticketQrCode: null,
        },
      ],
      concessions: [],
    } as never);

    renderLookup();
    const input = screen.getByPlaceholderText('VD: CNM-8X4K2P9Q');
    fireEvent.change(input, { target: { value: '  cnm-8x4k2p9q  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));

    expect(await screen.findByText('Zootopia 2')).toBeTruthy();
    expect(screen.getByText('gu***@example.com')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Mã QR vé/i })).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId('search').textContent).toBe('?code=CNM-8X4K2P9Q'),
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      '/bookings/lookup',
      { bookingCode: 'CNM-8X4K2P9Q' },
      { skipAuth: true, skipRefresh: true },
    );

    // Trying to cancel without a token shows inline field error
    fireEvent.click(screen.getByRole('button', { name: 'Hủy vé' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Xác nhận hủy vé' }));
    expect(
      await dialog.findByText(
        'Vui lòng nhập mã quản lý hủy vé hợp lệ từ email (tối thiểu 16 ký tự).',
      ),
    ).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('auto-loads email manage link in a new session, shows QR, and updates status after cancel', async () => {
    const token = 'gst_v1.payload123456.signature7890';
    const post = vi.spyOn(apiClient, 'post').mockImplementation(async (path) => {
      if (path === '/bookings/lookup') {
        return {
          bookingCode: 'CNM-8X4K2P9Q',
          showtimeId: '11111111-1111-4111-8111-111111111111',
          cinemaId: '22222222-2222-4222-8222-222222222222',
          status: 'confirmed',
          maskedCustomerName: 'N***** V** A',
          maskedCustomerEmail: 'gu***@example.com',
          maskedCustomerPhone: '090***4567',
          seatsTotalVnd: 95000,
          concessionsTotalVnd: 0,
          totalAmountVnd: 95000,
          confirmedAt: '2026-12-26T00:00:00.000Z',
          canManage: true,
          showtime: {
            movieTitle: 'Zootopia 2',
            cinemaName: 'Aura Q1',
            screenName: 'Phòng 01',
            startsAt: '2026-12-28T12:00:00.000Z',
          },
          seats: [
            {
              seatCode: 'E5',
              seatType: 'standard',
              unitPriceVnd: 95000,
              ticketQrCode: 'TKT-REAL-QR-CODE-001',
            },
          ],
          concessions: [],
        } as never;
      }
      if (path === '/bookings/CNM-8X4K2P9Q/cancel') {
        return {
          bookingCode: 'CNM-8X4K2P9Q',
          showtimeId: '11111111-1111-4111-8111-111111111111',
          status: 'cancelled',
          totalAmountVnd: 95000,
          showtime: {
            movieTitle: 'Zootopia 2',
            cinemaName: 'Aura Q1',
            screenName: 'Phòng 01',
            startsAt: '2026-12-28T12:00:00.000Z',
          },
          seats: [
            {
              seatCode: 'E5',
              seatType: 'standard',
              unitPriceVnd: 95000,
              ticketQrCode: 'TKT-REAL-QR-CODE-001',
            },
          ],
          concessions: [],
        } as never;
      }
      throw new Error(`Unexpected POST ${path}`);
    });

    renderLookup(`/tickets/lookup?code=CNM-8X4K2P9Q&token=${encodeURIComponent(token)}`);

    expect(await screen.findByText('Zootopia 2')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Mã QR vé TKT-REAL-QR-CODE-001' })).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Hủy vé' }));
    const dialog = within(screen.getByRole('dialog'));
    expect((dialog.getByLabelText(/Mã quản lý hủy vé/i) as HTMLInputElement).value).toBe(token);
    fireEvent.click(dialog.getByRole('button', { name: 'Xác nhận hủy vé' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/bookings/CNM-8X4K2P9Q/cancel',
        { guestManageToken: token },
        { skipAuth: true, skipRefresh: true },
      ),
    );

    expect(await screen.findByText('Đã hủy')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Mã QR vé/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hủy vé' })).toBeNull();
  });

  it('handles wrong booking code, invalid token, and past-cutoff cancellation errors', async () => {
    vi.spyOn(apiClient, 'post').mockImplementation(async (path) => {
      if (path === '/bookings/lookup') {
        throw new ApiClientError(404, 'BOOKING_NOT_FOUND', 'Booking not found');
      }
      throw new Error(`Unexpected POST ${path}`);
    });

    renderLookup();
    const input = screen.getByPlaceholderText('VD: CNM-8X4K2P9Q');
    fireEvent.change(input, { target: { value: '8X4K2P9Q' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    expect(
      await screen.findByText('Mã đặt chỗ phải có dạng CNM- kèm 8 ký tự (VD: CNM-8X4K2P9Q).'),
    ).toBeTruthy();

    fireEvent.change(input, { target: { value: 'CNM-NOTF0UND' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));
    expect(await screen.findByText('Không tìm thấy vé với mã đặt chỗ này.')).toBeTruthy();

    cleanup();
    vi.restoreAllMocks();

    vi.spyOn(apiClient, 'post').mockImplementation(async (path) => {
      if (path === '/bookings/lookup') {
        return {
          bookingCode: 'CNM-8X4K2P9Q',
          showtimeId: '11111111-1111-4111-8111-111111111111',
          cinemaId: '22222222-2222-4222-8222-222222222222',
          status: 'confirmed',
          maskedCustomerName: 'N***** V** A',
          maskedCustomerEmail: 'gu***@example.com',
          maskedCustomerPhone: '090***4567',
          seatsTotalVnd: 95000,
          concessionsTotalVnd: 0,
          totalAmountVnd: 95000,
          confirmedAt: '2026-12-26T00:00:00.000Z',
          canManage: true,
          showtime: {
            movieTitle: 'Zootopia 2',
            cinemaName: 'Aura Q1',
            screenName: 'Phòng 01',
            startsAt: '2026-12-26T15:00:00.000Z',
          },
          seats: [
            { seatCode: 'E5', seatType: 'standard', unitPriceVnd: 95000, ticketQrCode: null },
          ],
          concessions: [],
        } as never;
      }
      if (path === '/bookings/CNM-8X4K2P9Q/cancel') {
        throw new ApiClientError(
          409,
          'CANCELLATION_CUTOFF_PASSED',
          'Confirmed bookings can only be cancelled at least 2 hours before showtime',
        );
      }
      throw new Error(`Unexpected POST ${path}`);
    });

    renderLookup('/tickets/lookup?code=CNM-8X4K2P9Q&token=gst_valid_token_123456');
    expect(await screen.findByText('Zootopia 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy vé' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Xác nhận hủy vé' }));
    expect(
      await dialog.findByText('Đã quá thời hạn hủy vé trước giờ chiếu theo quy định của rạp.'),
    ).toBeTruthy();
  });

  it('clears URL token and omits old guestManageToken when looking up a different booking code', async () => {
    const tokenA = 'gst_v1.payloadA123456.signatureA';
    const post = vi.spyOn(apiClient, 'post').mockImplementation(async (path, body) => {
      if (path !== '/bookings/lookup') throw new Error(`Unexpected POST ${path}`);
      const payload = body as { bookingCode: string; guestManageToken?: string };
      if (payload.bookingCode === 'CNM-AAAAAAAA') {
        return {
          bookingCode: 'CNM-AAAAAAAA',
          showtimeId: '11111111-1111-4111-8111-111111111111',
          cinemaId: '22222222-2222-4222-8222-222222222222',
          status: 'confirmed',
          maskedCustomerName: 'N***** V** A',
          maskedCustomerEmail: 'a***@example.com',
          maskedCustomerPhone: '090***1111',
          seatsTotalVnd: 95000,
          concessionsTotalVnd: 0,
          totalAmountVnd: 95000,
          confirmedAt: '2026-12-26T00:00:00.000Z',
          canManage: true,
          showtime: {
            movieTitle: 'Phim A',
            cinemaName: 'Aura Q1',
            screenName: 'Phòng 01',
            startsAt: '2026-12-28T12:00:00.000Z',
          },
          seats: [
            { seatCode: 'A1', seatType: 'standard', unitPriceVnd: 95000, ticketQrCode: 'TKT-A1' },
          ],
          concessions: [],
        } as never;
      }
      if (payload.bookingCode === 'CNM-BBBBBBBB') {
        expect(payload.guestManageToken).toBeUndefined();
        return {
          bookingCode: 'CNM-BBBBBBBB',
          showtimeId: '11111111-1111-4111-8111-111111111111',
          cinemaId: '22222222-2222-4222-8222-222222222222',
          status: 'confirmed',
          maskedCustomerName: 'T*** V** B',
          maskedCustomerEmail: 'b***@example.com',
          maskedCustomerPhone: '090***2222',
          seatsTotalVnd: 95000,
          concessionsTotalVnd: 0,
          totalAmountVnd: 95000,
          confirmedAt: '2026-12-26T00:00:00.000Z',
          canManage: false,
          showtime: {
            movieTitle: 'Phim B',
            cinemaName: 'Aura Q1',
            screenName: 'Phòng 02',
            startsAt: '2026-12-28T15:00:00.000Z',
          },
          seats: [
            { seatCode: 'B2', seatType: 'standard', unitPriceVnd: 95000, ticketQrCode: null },
          ],
          concessions: [],
        } as never;
      }
      throw new Error(`Unexpected bookingCode ${payload.bookingCode}`);
    });

    renderLookup(`/tickets/lookup?code=CNM-AAAAAAAA&token=${encodeURIComponent(tokenA)}`);
    expect(await screen.findByText('Phim A')).toBeTruthy();

    const input = screen.getByPlaceholderText('VD: CNM-8X4K2P9Q');
    fireEvent.change(input, { target: { value: 'CNM-BBBBBBBB' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tra cứu' }));

    expect(await screen.findByText('Phim B')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId('search').textContent).toBe('?code=CNM-BBBBBBBB'),
    );
    expect(screen.queryByRole('img', { name: /Mã QR vé/i })).toBeNull();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post).toHaveBeenLastCalledWith(
      '/bookings/lookup',
      { bookingCode: 'CNM-BBBBBBBB' },
      { skipAuth: true, skipRefresh: true },
    );
  });
});
