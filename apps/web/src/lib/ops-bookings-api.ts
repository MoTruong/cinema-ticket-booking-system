import type { Booking, BookingStatus, PaginatedBookingsResponse } from '@ctbs/shared';
import { apiClient } from './api-client';

export interface OpsBookingsQueryParams {
  cinemaId?: string;
  showtimeId?: string;
  status?: BookingStatus;
  bookingCode?: string;
  page?: number;
  pageSize?: number;
}

export const opsBookingsApi = {
  listBookings: (params: OpsBookingsQueryParams): Promise<PaginatedBookingsResponse> => {
    const query = new URLSearchParams({
      page: String(params.page ?? 1),
      pageSize: String(params.pageSize ?? 5),
    });
    if (params.cinemaId) query.set('cinemaId', params.cinemaId);
    if (params.showtimeId) query.set('showtimeId', params.showtimeId);
    if (params.status) query.set('status', params.status);
    if (params.bookingCode) query.set('bookingCode', params.bookingCode);
    return apiClient.get<PaginatedBookingsResponse>(`/bookings?${query}`);
  },

  getBookingDetail: (bookingCode: string): Promise<Booking> =>
    apiClient.get<Booking>(`/bookings/${encodeURIComponent(bookingCode)}`),
};
