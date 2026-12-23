import type {
  CreateShowtimeRequest,
  PaginatedShowtimesResponse,
  Screen,
  ScreenFormat,
  Showtime,
  ShowtimeStatus,
} from '@ctbs/shared';
import type { StatusTone } from '@/components/admin/AdminTable';
import { apiClient } from '@/lib/api-client';

export interface OpsShowtimeQueryParams {
  cinemaId?: string;
  movieId?: string;
  date?: string;
  format?: ScreenFormat | '';
  status?: ShowtimeStatus | '';
  page?: number;
  pageSize?: number;
}

export interface ShowtimeStatusAction {
  next: ShowtimeStatus;
  label: string;
  variant?: 'default' | 'outline' | 'destructive';
}

export const SHOWTIME_STATUS_META: Record<
  ShowtimeStatus,
  { label: string; tone: StatusTone; actions: readonly ShowtimeStatusAction[] }
> = {
  draft: {
    label: 'Nháp',
    tone: 'gray',
    actions: [
      { next: 'on_sale', label: 'Mở bán', variant: 'default' },
      { next: 'cancelled', label: 'Hủy suất', variant: 'destructive' },
    ],
  },
  on_sale: {
    label: 'Đang mở bán',
    tone: 'green',
    actions: [
      { next: 'started', label: 'Bắt đầu', variant: 'default' },
      { next: 'cancelled', label: 'Hủy suất', variant: 'destructive' },
    ],
  },
  started: {
    label: 'Đang chiếu',
    tone: 'purple',
    actions: [{ next: 'completed', label: 'Kết thúc', variant: 'outline' }],
  },
  completed: {
    label: 'Đã kết thúc',
    tone: 'amber',
    actions: [],
  },
  cancelled: {
    label: 'Đã hủy',
    tone: 'red',
    actions: [],
  },
};

export const SHOWTIME_STATUS_OPTIONS: { label: string; value: ShowtimeStatus }[] = [
  { label: 'Nháp', value: 'draft' },
  { label: 'Đang mở bán', value: 'on_sale' },
  { label: 'Đang chiếu', value: 'started' },
  { label: 'Đã kết thúc', value: 'completed' },
  { label: 'Đã hủy', value: 'cancelled' },
];

/** Convert a Vietnam-local date (`YYYY-MM-DD`) and time (`HH:mm`) into an ISO-8601 UTC string. */
export function vnDateTimeToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+07:00`).toISOString();
}

/** Add `durationMinutes` to a `HH:mm` time string on the given date, returning `{ endDate, endTime }`. */
export function addMinutesToVnDateTime(
  date: string,
  time: string,
  durationMinutes: number,
): { endDate: string; endTime: string } {
  const startMs = Date.parse(`${date}T${time}:00+07:00`);
  if (Number.isNaN(startMs)) return { endDate: date, endTime: time };
  const endVn = new Date(startMs + durationMinutes * 60_000 + 7 * 3_600_000);
  const iso = endVn.toISOString();
  return { endDate: iso.slice(0, 10), endTime: iso.slice(11, 16) };
}

export const showtimeOpsApi = {
  listShowtimes: (params: OpsShowtimeQueryParams): Promise<PaginatedShowtimesResponse> => {
    const query = new URLSearchParams();
    if (params.cinemaId) query.set('cinemaId', params.cinemaId);
    if (params.movieId) query.set('movieId', params.movieId);
    if (params.date) query.set('date', params.date);
    if (params.format) query.set('format', params.format);
    if (params.status) query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return apiClient.get<PaginatedShowtimesResponse>(qs ? `/showtimes?${qs}` : '/showtimes');
  },

  listCinemaScreens: async (cinemaId: string): Promise<Screen[]> => {
    const raw = await apiClient.get<{ data?: Screen[] } | Screen[]>(
      `/cinemas/${encodeURIComponent(cinemaId)}/screens`,
    );
    return Array.isArray(raw) ? raw : (raw.data ?? []);
  },

  createShowtime: (payload: CreateShowtimeRequest): Promise<Showtime> =>
    apiClient.post<Showtime>('/showtimes', payload),

  updateShowtimeStatus: (showtimeId: string, status: ShowtimeStatus): Promise<Showtime> =>
    apiClient.patch<Showtime>(`/showtimes/${encodeURIComponent(showtimeId)}/status`, { status }),
};
