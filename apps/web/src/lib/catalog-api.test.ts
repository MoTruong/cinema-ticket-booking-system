import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './api-client';
import { catalogApi, normalizePaginated, toCatalogMovie, toCatalogShowtime } from './catalog-api';

describe('catalog-api', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes { data, pagination } responses cleanly', () => {
    const res = normalizePaginated({
      data: [{ id: '1' }],
      pagination: { page: 2, pageSize: 8, totalItems: 18, totalPages: 3 },
    });
    expect(res).toEqual({
      items: [{ id: '1' }],
      meta: { page: 2, limit: 8, total: 18, totalPages: 3 },
    });
  });

  it('normalizes { items, meta } and plain array responses', () => {
    const arrRes = normalizePaginated([{ id: 'a' }, { id: 'b' }], { page: 1, limit: 10 });
    expect(arrRes).toEqual({
      items: [{ id: 'a' }, { id: 'b' }],
      meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
    });
  });

  it('maps raw API movie and showtime objects with safe defaults', () => {
    const movie = toCatalogMovie({
      id: 'm1',
      title: 'Hành Trình Ngân Hà',
      durationMinutes: 132,
      releaseDate: '2026-12-01',
      ageRating: 'T13',
      status: 'now_showing',
    });
    expect(movie.title).toBe('Hành Trình Ngân Hà');
    expect(movie.genres).toEqual([]);

    const showtime = toCatalogShowtime({
      id: 's1',
      movieId: 'm1',
      cinemaId: 'c1',
      cinemaName: 'AURA Thủ Đức',
      screenName: 'Phòng 1',
      format: 'IMAX',
      startsAt: '2026-12-20T19:00:00+07:00',
      basePriceVnd: 120000,
    });
    expect(showtime.minPriceVnd).toBe(120000);
    expect(showtime.format).toBe('IMAX');
  });

  it('sends pageSize query param when calling getMovies', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: [],
      pagination: { page: 1, pageSize: 8, totalItems: 0, totalPages: 1 },
    });
    await catalogApi.getMovies({ q: 'Hanh Trinh', page: 2, limit: 8 });
    expect(spy).toHaveBeenCalledWith('/movies?q=Hanh+Trinh&page=2&pageSize=8', { skipAuth: true });
  });

  it('serializes upcomingOnly when calling getShowtimes', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: [],
      pagination: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
    });
    await catalogApi.getShowtimes({
      cinemaId: 'c1',
      status: 'on_sale',
      upcomingOnly: true,
      limit: 100,
    });
    expect(spy).toHaveBeenCalledWith(
      '/showtimes?cinemaId=c1&status=on_sale&upcomingOnly=true&pageSize=100',
      { skipAuth: true },
    );
  });

  it('forwards guestManageToken in cancelGuestBooking', async () => {
    const spy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      bookingCode: 'CNM-ABC123',
      status: 'cancelled',
      totalAmountVnd: 95000,
    });
    await catalogApi.cancelGuestBooking('CNM-ABC123', {
      reason: 'Đổi lịch',
      guestManageToken: 'gst_secret1234567890',
    });
    expect(spy).toHaveBeenCalledWith(
      '/bookings/CNM-ABC123/cancel',
      { reason: 'Đổi lịch', guestManageToken: 'gst_secret1234567890' },
      { skipAuth: true, skipRefresh: true },
    );
  });
});
