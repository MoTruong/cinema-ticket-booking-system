// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/auth-context';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { resetAuthSessionForTests, setAuthenticatedSession } from '@/lib/auth-session';
import type { AuthenticatedRole, AuthUser } from '@/lib/auth-types';
import { queryClient } from '@/lib/query-client';
import {
  fillDailyBuckets,
  occupancyByDay,
  occupancyByWeekSlot,
  revenueSlices,
} from '@/components/admin/ReportCharts';
import { Component as ReportsPage } from './ReportsPage';

const CINEMA_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_CINEMA_ID = '66666666-6666-4666-8666-666666666666';
const MOVIE_ID = '33333333-3333-4333-8333-333333333333';

function makeUser(role: AuthenticatedRole): AuthUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${role}@cinema.local`,
    fullName: `Nhân sự ${role}`,
    phone: null,
    role,
    cinemaId: role === 'manager' ? CINEMA_ID : null,
    isEmailVerified: true,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

const revenue = {
  from: '2026-12-01',
  to: '2026-12-31',
  groupBy: 'day',
  summary: {
    totalBookings: 3,
    totalTicketsSold: 5,
    totalSeatsRevenueVnd: 790000,
    totalConcessionsRevenueVnd: 95000,
    totalRevenueVnd: 885000,
  },
  buckets: [
    {
      key: '2026-12-16',
      label: '16/12/2026',
      bookingsCount: 2,
      ticketsSold: 4,
      seatsRevenueVnd: 650000,
      concessionsRevenueVnd: 65000,
      totalRevenueVnd: 715000,
    },
  ],
};

const occupancy = {
  from: '2026-12-01',
  to: '2026-12-31',
  totalShowtimes: 1,
  totalSeats: 96,
  totalSoldSeats: 12,
  averageOccupancyRate: 12.5,
  items: [
    {
      showtimeId: '55555555-5555-4555-8555-555555555555',
      cinemaId: CINEMA_ID,
      cinemaName: 'AURA Làng Đại Học',
      screenId: '44444444-4444-4444-8444-444444444444',
      screenName: 'Phòng 01',
      movieId: MOVIE_ID,
      movieTitle: 'Con Mắt Thứ Ba',
      startsAt: '2026-12-16T12:00:00.000Z',
      totalSeats: 96,
      soldSeats: 12,
      occupancyRate: 12.5,
    },
  ],
};

function mockApi(reports: (path: string) => unknown) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
    if (path.startsWith('/reports/')) return reports(path) as never;
    if (path === '/cinemas') return [{ id: CINEMA_ID, name: 'AURA Làng Đại Học' }] as never;
    if (path.startsWith('/cinemas/')) return { id: CINEMA_ID, name: 'AURA Làng Đại Học' } as never;
    if (path.startsWith('/movies')) return { data: [], pagination: { totalItems: 0 } } as never;
    throw new Error(`Unexpected GET ${path}`);
  });
}

function renderPage(url: string) {
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/manager/reports" element={<ReportsPage />} />
            <Route path="/admin/dashboard" element={<ReportsPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('ReportsPage (S3-18)', () => {
  beforeAll(() => {
    // Recharts' ResponsiveContainer needs ResizeObserver, which jsdom lacks
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionForTests();
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows KPI cards with the change vs the previous period of the same length', async () => {
    setAuthenticatedSession('tok-admin', makeUser('admin'));
    const PREV = 'from=2026-10-31&to=2026-11-30';
    const prevRevenue = {
      ...revenue,
      // 2 orders of 295.000 ₫ → average order value unchanged
      summary: { ...revenue.summary, totalRevenueVnd: 590000, totalBookings: 2 },
    };
    const get = mockApi((path) => {
      const isPrev = path.includes(PREV);
      if (path.startsWith('/reports/revenue')) return isPrev ? prevRevenue : revenue;
      return isPrev ? { ...occupancy, averageOccupancyRate: 10 } : occupancy;
    });

    renderPage('/admin/dashboard?from=2026-12-01&to=2026-12-31');

    expect(await screen.findByText('885.000 ₫')).toBeTruthy();
    expect(screen.getByText('95.000 ₫')).toBeTruthy();
    expect(screen.getByText('12,5%', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('Con Mắt Thứ Ba')).toBeTruthy();
    expect(screen.getByText('Thứ 4 · Tối 12,5%')).toBeTruthy();
    expect(await screen.findByText('+50%')).toBeTruthy();
    expect(screen.getByText('+2,5 điểm %')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/reports/revenue?from=2026-12-01&to=2026-12-31&groupBy=day');
    expect(get).toHaveBeenCalledWith('/reports/occupancy?from=2026-12-01&to=2026-12-31');
    expect(get).toHaveBeenCalledWith(`/reports/revenue?${PREV}&groupBy=day`);
  });

  it('fills days without bookings with zero buckets', () => {
    const filled = fillDailyBuckets(revenue.buckets, '2026-12-15', '2026-12-17');
    expect(filled.map((b) => [b.key, b.totalRevenueVnd])).toEqual([
      ['2026-12-15', 0],
      ['2026-12-16', 715000],
      ['2026-12-17', 0],
    ]);
    expect(filled[0]?.label).toBe('15/12/2026');
  });

  it('keeps the top revenue slices and folds the rest into "Khác"', () => {
    const b = revenue.buckets[0]!;
    const buckets = [100, 0, 300, 200].map((v, i) => ({
      ...b,
      label: `P${i}`,
      totalRevenueVnd: v,
    }));
    expect(revenueSlices(buckets, 2).map((s) => [s.name, s.value])).toEqual([
      ['P2', 300],
      ['P3', 200],
      ['Khác', 100],
    ]);
  });

  it('groups occupancy by weekday × time slot and by day, weighted by seats', () => {
    const base = occupancy.items[0]!;
    const items = [
      base, // Wed 19:00 VN, 12/96
      {
        ...base,
        showtimeId: 'b',
        startsAt: '2026-12-16T13:00:00.000Z',
        soldSeats: 4,
        totalSeats: 4,
      },
      // Sat 00:30 VN belongs to Friday night's programme
      {
        ...base,
        showtimeId: 'c',
        movieId: 'm2',
        movieTitle: 'Phim B',
        startsAt: '2026-12-18T17:30:00.000Z',
      },
    ];

    const grid = occupancyByWeekSlot(items);
    expect(grid[2]![2]).toMatchObject({
      slot: 'evening',
      showtimes: 2,
      soldSeats: 16,
      totalSeats: 100,
    });
    expect(grid[2]![2]!.rate).toBe(16);
    expect(grid[4]![3]).toMatchObject({ slot: 'late_night', showtimes: 1 });
    expect(grid[5]!.every((c) => c.showtimes === 0)).toBe(true);

    expect(occupancyByDay(items, '2026-12-16', '2026-12-19')).toEqual([
      { key: '2026-12-16', showtimes: 2, rate: 16 },
      { key: '2026-12-17', showtimes: 0, rate: null },
      { key: '2026-12-18', showtimes: 1, rate: 12.5 },
      { key: '2026-12-19', showtimes: 0, rate: null },
    ]);
  });

  it('pins a manager to their own cinema even when the URL names another one', async () => {
    setAuthenticatedSession('tok-mgr', makeUser('manager'));
    const get = mockApi((path) => (path.startsWith('/reports/revenue') ? revenue : occupancy));

    renderPage(`/manager/reports?from=2026-12-01&to=2026-12-31&cinemaId=${OTHER_CINEMA_ID}`);

    const cinemaSelect = (await screen.findByLabelText('Cụm rạp')) as HTMLSelectElement;
    expect(cinemaSelect.disabled).toBe(true);
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith(
        `/reports/occupancy?from=2026-12-01&to=2026-12-31&cinemaId=${CINEMA_ID}`,
      ),
    );
    const reportCalls = get.mock.calls
      .map(([path]) => path)
      .filter((p) => p.startsWith('/reports'));
    expect(reportCalls.some((p) => p.includes(OTHER_CINEMA_ID))).toBe(false);
  });

  it('shows the API error and retries on demand', async () => {
    setAuthenticatedSession('tok-admin', makeUser('admin'));
    let fail = true;
    const get = mockApi((path) => {
      if (fail) throw new ApiClientError(500, 'INTERNAL_ERROR', 'Máy chủ đang bận');
      return path.startsWith('/reports/revenue') ? revenue : occupancy;
    });

    renderPage('/admin/dashboard?from=2026-12-01&to=2026-12-31');

    expect(await screen.findByText('Máy chủ đang bận')).toBeTruthy();
    fail = false;
    const callsBefore = get.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('885.000 ₫')).toBeTruthy();
    expect(get.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(screen.queryByText('Máy chủ đang bận')).toBeNull();
  });
});
