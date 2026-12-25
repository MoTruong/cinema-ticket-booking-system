import { apiClient } from './api-client';

export interface StaffShowtime {
  id: string;
  cinemaId: string;
  movieTitle: string;
  cinemaName: string;
  screenName: string;
  startsAt: string;
  endsAt: string;
  status: 'draft' | 'on_sale' | 'started' | 'completed' | 'cancelled';
}

export interface ShowtimeAttendee {
  bookingSeatId: string;
  bookingCode: string;
  seatCode: string;
  seatType: 'standard' | 'vip' | 'couple';
  ticketQrCode: string | null;
  customerName: string;
  customerPhone: string;
  checkInStatus: 'not_checked_in' | 'checked_in';
  checkedInAt: string | null;
}

export interface ShowtimeAttendeesResponse {
  showtimeId: string;
  summary: {
    totalValidTickets: number;
    checkedInCount: number;
    notCheckedInCount: number;
  };
  data: ShowtimeAttendee[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export interface CheckInTicketResponse {
  bookingCode: string;
  bookingSeatId: string;
  showtimeId: string;
  seatCode: string;
  seatType: 'standard' | 'vip' | 'couple';
  customerName: string;
  movieTitle: string;
  cinemaName: string;
  screenName: string;
  startsAt: string;
  checkedInAt: string;
}

export const staffApi = {
  listCinemas: async (): Promise<{ id: string; name: string }[]> => {
    const result: { id: string; name: string }[] = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const response = await apiClient.get<{
        data: { id: string; name: string }[];
        pagination: { totalPages: number };
      }>(`/cinemas?page=${page}&pageSize=100`);
      result.push(...response.data);
      totalPages = response.pagination.totalPages;
      page += 1;
    }
    return result;
  },
  listShowtimes: async (cinemaId: string, date: string): Promise<StaffShowtime[]> => {
    const result: StaffShowtime[] = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages) {
      const query = new URLSearchParams({ cinemaId, date, page: String(page), pageSize: '100' });
      if (!date) query.delete('date');
      const response = await apiClient.get<{
        data: StaffShowtime[];
        pagination: { totalPages: number };
      }>(`/showtimes?${query}`);
      result.push(...response.data);
      totalPages = response.pagination.totalPages;
      page += 1;
    }
    return result.filter(
      (showtime) => showtime.status === 'on_sale' || showtime.status === 'started',
    );
  },
  getShowtime: (showtimeId: string) =>
    apiClient.get<StaffShowtime>(`/showtimes/${encodeURIComponent(showtimeId)}`),
  listAttendees: (
    showtimeId: string,
    params: { q: string; status: string; page: number; pageSize: number },
  ): Promise<ShowtimeAttendeesResponse> => {
    const query = new URLSearchParams({
      page: String(params.page),
      pageSize: String(params.pageSize),
    });
    if (params.q.trim()) query.set('q', params.q.trim());
    if (params.status) query.set('status', params.status);
    return apiClient.get(`/showtimes/${encodeURIComponent(showtimeId)}/attendees?${query}`);
  },
  checkIn: (showtimeId: string, ticketQrCode: string) =>
    apiClient.post<CheckInTicketResponse>('/tickets/check-in', { showtimeId, ticketQrCode }),
};
