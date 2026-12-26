// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { apiClient, ApiClientError } from '@/lib/api-client';
import { Component } from './CheckInPage';
import { vnDateKey } from '@/lib/vn-time';

vi.mock('@/hooks/use-ops', () => ({
  useOpsContext: () => ({ role: 'staff', scope: { cinemaId: 'cinema-1', label: 'Rạp A' } }),
}));

const showtime = {
  id: 'showtime-1',
  cinemaId: 'cinema-1',
  movieTitle: 'Phim A',
  cinemaName: 'Rạp A',
  screenName: 'Phòng 1',
  startsAt: '2026-12-23T12:00:00.000Z',
  endsAt: '2026-12-23T14:00:00.000Z',
  status: 'on_sale',
};

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/staff/check-in?showtimeId=showtime-1&date=2026-12-23']}>
        <Component />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Staff check-in', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('offers the next available date when empty, then opens the scan form', async () => {
    const day = vnDateKey(new Date(Date.now() + 86400000));
    const nextShowtime = { ...showtime, startsAt: `${day}T12:00:00.000Z` };
    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.includes('/attendees?'))
        return {
          summary: { totalValidTickets: 0, checkedInCount: 0, notCheckedInCount: 0 },
          data: [],
          pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 0 },
        } as never;
      const date = new URL(path, 'http://localhost').searchParams.get('date');
      return {
        data: !date || date === day ? [nextShowtime] : [],
        pagination: { totalPages: 1 },
      } as never;
    });
    renderPage();
    const find = await screen.findByRole('button', { name: 'Xem ngày có suất gần nhất' });
    expect(screen.queryByPlaceholderText('Quét hoặc nhập mã vé')).toBeNull();
    fireEvent.click(find);
    expect(await screen.findByPlaceholderText('Quét hoặc nhập mã vé')).toBeTruthy();
    expect((screen.getByLabelText('Ngày chiếu') as HTMLInputElement).value).toBe(day);
  });

  it('checks in two seats independently, keeps duplicate counts stable, and reports invalid codes', async () => {
    const checked = new Set<string>();
    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.startsWith('/showtimes?')) {
        return { data: [showtime], pagination: { totalPages: 1 } } as never;
      }
      if (path.startsWith('/showtimes/showtime-1/attendees?')) {
        const query = new URL(path, 'http://localhost').searchParams;
        const all = ['VE-1', 'VE-2'].map((code, index) => ({
          bookingSeatId: `seat-${index}`,
          bookingCode: 'BOOK-1',
          seatCode: `A${index + 1}`,
          seatType: 'standard',
          ticketQrCode: code,
          customerName: 'Khách A',
          customerPhone: '0900',
          checkInStatus: checked.has(code) ? 'checked_in' : 'not_checked_in',
          checkedInAt: checked.has(code) ? '2026-12-23T12:00:00.000Z' : null,
        }));
        const rows =
          query.get('status') === 'not_checked_in'
            ? all.filter((row) => row.checkInStatus === 'not_checked_in')
            : all;
        return {
          showtimeId: 'showtime-1',
          summary: {
            totalValidTickets: 2,
            checkedInCount: checked.size,
            notCheckedInCount: 2 - checked.size,
          },
          data: rows,
          pagination: { page: 1, pageSize: 5, totalItems: rows.length, totalPages: 1 },
        } as never;
      }
      throw new Error(`Unexpected GET ${path}`);
    });
    const post = vi.spyOn(apiClient, 'post').mockImplementation(async (_path, body) => {
      const code = (body as { ticketQrCode: string }).ticketQrCode;
      if (!['VE-1', 'VE-2'].includes(code))
        throw new ApiClientError(404, 'TICKET_NOT_FOUND', 'Not found');
      if (checked.has(code)) throw new ApiClientError(409, 'TICKET_ALREADY_CHECKED_IN', 'Used');
      checked.add(code);
      return {
        seatCode: code === 'VE-1' ? 'A1' : 'A2',
        seatType: 'standard',
        customerName: 'Khách A',
        movieTitle: 'Phim A',
      } as never;
    });
    renderPage();
    expect(await screen.findByText('Đã soát 0/2 vé')).toBeTruthy();

    async function scan(code: string) {
      fireEvent.change(screen.getByPlaceholderText('Quét hoặc nhập mã vé'), {
        target: { value: code },
      });
      fireEvent.submit(screen.getByPlaceholderText('Quét hoặc nhập mã vé').closest('form')!);
    }

    await scan('VE-1');
    expect(await screen.findByText('Đã soát 1/2 vé')).toBeTruthy();
    expect((screen.getByPlaceholderText('Quét hoặc nhập mã vé') as HTMLInputElement).value).toBe(
      '',
    );
    expect(document.activeElement).toBe(screen.getByPlaceholderText('Quét hoặc nhập mã vé'));
    await scan('VE-1');
    expect(await screen.findByText('Vé này đã được soát trước đó.')).toBeTruthy();
    expect(screen.getByText('Đã soát 1/2 vé')).toBeTruthy();
    await scan('VE-2');
    expect(await screen.findByText('Đã soát 2/2 vé')).toBeTruthy();
    await scan('SAI');
    expect(await screen.findByText('Không tìm thấy mã vé này.')).toBeTruthy();
    expect(screen.getByText('Đã soát 2/2 vé')).toBeTruthy();
    expect(post).toHaveBeenCalledWith('/tickets/check-in', {
      showtimeId: 'showtime-1',
      ticketQrCode: 'VE-1',
    });

    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'not_checked_in' } });
    await waitFor(() => expect(screen.getByText('Không có vé')).toBeTruthy());
  });
});
