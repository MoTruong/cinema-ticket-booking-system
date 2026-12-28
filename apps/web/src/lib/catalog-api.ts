import { apiClient } from './api-client';
import type {
  CatalogCinema,
  CatalogMovie,
  CatalogShowtime,
  ScreenFormat,
} from '@/data/catalog.mock';

export interface PaginatedList<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface RawPaginatedApi<T> {
  data?: T[];
  items?: T[];
  meta?: PaginatedList<T>['meta'];
  pagination?: { page?: number; pageSize?: number; totalItems?: number; totalPages?: number };
}

export interface MovieQueryParams {
  q?: string;
  status?: 'now_showing' | 'coming_soon';
  genreId?: string;
  page?: number;
  limit?: number;
}

export interface ShowtimeQueryParams {
  movieId?: string;
  cinemaId?: string;
  date?: string;
  format?: string;
  timeSlot?: string;
  status?: 'draft' | 'on_sale' | 'started' | 'completed' | 'cancelled';
  upcomingOnly?: boolean;
  page?: number;
  limit?: number;
}

export interface GuestLookupPayload {
  bookingCode: string;
  guestManageToken?: string;
}

export interface GuestBookingSeat {
  seatCode?: string;
  rowLabel?: string;
  seatNumber?: number;
  seatType: 'standard' | 'vip' | 'couple';
  unitPriceVnd?: number;
  priceVnd?: number;
  ticketQrCode?: string | null;
}

export interface GuestBookingConcession {
  itemName?: string;
  name?: string;
  quantity: number;
  unitPriceVnd: number;
  lineTotalVnd?: number;
  totalPriceVnd?: number;
}

export interface GuestBookingResponse {
  bookingCode: string;
  showtimeId?: string;
  cinemaId?: string;
  status: 'pending_payment' | 'confirmed' | 'cancelled' | 'expired' | 'refunded';
  maskedCustomerName?: string;
  maskedCustomerEmail?: string;
  maskedCustomerPhone?: string;
  confirmedAt?: string | null;
  canManage?: boolean;
  movieTitle?: string;
  cinemaName?: string;
  roomName?: string;
  screenName?: string;
  startsAt?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  seats?: GuestBookingSeat[];
  concessions?: GuestBookingConcession[];
  seatsTotalVnd?: number;
  concessionsTotalVnd?: number;
  totalAmountVnd: number;
  createdAt?: string;
  showtime?: {
    id?: string;
    movieId?: string;
    movieTitle?: string;
    cinemaId?: string;
    cinemaName?: string;
    screenId?: string;
    screenName?: string;
    format?: string;
    startsAt?: string;
    endsAt?: string;
  };
}

function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/** Normalize both { data, pagination } and { items, meta } API responses. */
export function normalizePaginated<T>(
  raw: PaginatedList<T> | RawPaginatedApi<T> | T[],
  fallback?: { page?: number; limit?: number },
): PaginatedList<T> {
  if (Array.isArray(raw)) {
    return {
      items: raw,
      meta: {
        page: fallback?.page ?? 1,
        limit: fallback?.limit ?? (raw.length || 10),
        total: raw.length,
        totalPages: 1,
      },
    };
  }
  const list = ('data' in raw && Array.isArray(raw.data) ? raw.data : raw.items) ?? [];
  if ('meta' in raw && raw.meta) {
    return { items: list, meta: raw.meta };
  }
  if ('pagination' in raw && raw.pagination) {
    return {
      items: list,
      meta: {
        page: raw.pagination.page ?? fallback?.page ?? 1,
        limit: raw.pagination.pageSize ?? fallback?.limit ?? (list.length || 10),
        total: raw.pagination.totalItems ?? list.length,
        totalPages: raw.pagination.totalPages ?? 1,
      },
    };
  }
  return {
    items: list,
    meta: {
      page: fallback?.page ?? 1,
      limit: fallback?.limit ?? (list.length || 10),
      total: list.length,
      totalPages: 1,
    },
  };
}

export function toCatalogMovie(raw: Record<string, unknown>): CatalogMovie {
  const statusRaw = raw.status === 'coming_soon' ? 'coming_soon' : 'now_showing';
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    synopsis: typeof raw.synopsis === 'string' ? raw.synopsis : null,
    durationMinutes: Number(raw.durationMinutes ?? 120),
    releaseDate: String(raw.releaseDate ?? ''),
    ageRating: (raw.ageRating as CatalogMovie['ageRating']) ?? 'P',
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : null,
    director: typeof raw.director === 'string' ? raw.director : null,
    castMembers: typeof raw.castMembers === 'string' ? raw.castMembers : null,
    posterUrl: typeof raw.posterUrl === 'string' ? raw.posterUrl : null,
    trailerUrl: typeof raw.trailerUrl === 'string' ? raw.trailerUrl : null,
    status: statusRaw,
    genres: Array.isArray(raw.genres) ? (raw.genres as Array<{ id: string; name: string }>) : [],
  };
}

export function toCatalogCinema(raw: Record<string, unknown>): CatalogCinema {
  const slug = typeof raw.slug === 'string' && raw.slug.trim().length > 0 ? raw.slug.trim() : '';
  const fallbackImage = slug ? `/theaters/${slug}.jpg` : '/theaters/lang-dai-hoc.jpg';
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    address: String(raw.address ?? ''),
    city: String(raw.city ?? 'TP. Hồ Chí Minh'),
    imageUrl:
      typeof raw.imageUrl === 'string' && raw.imageUrl.length > 0 ? raw.imageUrl : fallbackImage,
  };
}

export function toCatalogShowtime(raw: Record<string, unknown>): CatalogShowtime {
  return {
    id: String(raw.id ?? ''),
    movieId: String(raw.movieId ?? ''),
    cinemaId: String(raw.cinemaId ?? ''),
    cinemaName: String(raw.cinemaName ?? 'Aura Cinema'),
    screenName: String(raw.screenName ?? 'Phòng chiếu'),
    format: (raw.format as ScreenFormat) ?? '2D',
    startsAt: String(raw.startsAt ?? ''),
    minPriceVnd: Number(raw.minPriceVnd ?? raw.basePriceVnd ?? 75000),
  };
}

export const catalogApi = {
  getMovies: async (
    params: MovieQueryParams = {},
    signal?: AbortSignal,
  ): Promise<PaginatedList<CatalogMovie>> => {
    const { limit, ...rest } = params;
    const qs = buildQueryString({ ...rest, pageSize: limit });
    const raw = await apiClient.get<
      | PaginatedList<Record<string, unknown>>
      | RawPaginatedApi<Record<string, unknown>>
      | Record<string, unknown>[]
    >(`/movies${qs}`, { skipAuth: true, signal });
    const normalized = normalizePaginated(raw, { page: params.page, limit });
    return {
      items: normalized.items.map(toCatalogMovie),
      meta: normalized.meta,
    };
  },

  autocompleteMovies: async (q: string, signal?: AbortSignal): Promise<CatalogMovie[]> => {
    const trimmed = q.trim().replace(/\s+/g, ' ');
    if (!trimmed) return [];
    const qs = buildQueryString({ q: trimmed, limit: 8 });
    const raw = await apiClient.get<
      | { data?: Record<string, unknown>[]; items?: Record<string, unknown>[] }
      | Record<string, unknown>[]
    >(`/movies/autocomplete${qs}`, { skipAuth: true, signal });
    const items = Array.isArray(raw) ? raw : (raw.data ?? raw.items ?? []);
    return items.map(toCatalogMovie);
  },

  getMovieDetail: async (movieId: string): Promise<CatalogMovie> => {
    const raw = await apiClient.get<{ data?: Record<string, unknown> } | Record<string, unknown>>(
      `/movies/${encodeURIComponent(movieId)}`,
      { skipAuth: true },
    );
    const item =
      'data' in raw && raw.data && typeof raw.data === 'object'
        ? (raw.data as Record<string, unknown>)
        : (raw as Record<string, unknown>);
    return toCatalogMovie(item);
  },

  getShowtimeDetail: async (showtimeId: string): Promise<CatalogShowtime> => {
    const raw = await apiClient.get<{ data?: Record<string, unknown> } | Record<string, unknown>>(
      `/showtimes/${encodeURIComponent(showtimeId)}`,
      { skipAuth: true },
    );
    const item =
      'data' in raw && raw.data && typeof raw.data === 'object'
        ? (raw.data as Record<string, unknown>)
        : (raw as Record<string, unknown>);
    return toCatalogShowtime(item);
  },

  getCinemas: async (): Promise<CatalogCinema[]> => {
    const raw = await apiClient.get<
      | PaginatedList<Record<string, unknown>>
      | RawPaginatedApi<Record<string, unknown>>
      | Record<string, unknown>[]
    >('/cinemas', { skipAuth: true });
    return normalizePaginated(raw).items.map(toCatalogCinema);
  },

  getShowtimes: async (params: ShowtimeQueryParams = {}): Promise<CatalogShowtime[]> => {
    const { limit, ...rest } = params;
    const qs = buildQueryString({ ...rest, pageSize: limit ?? 100 });
    const raw = await apiClient.get<
      | PaginatedList<Record<string, unknown>>
      | RawPaginatedApi<Record<string, unknown>>
      | Record<string, unknown>[]
    >(`/showtimes${qs}`, { skipAuth: true });
    return normalizePaginated(raw).items.map(toCatalogShowtime);
  },

  lookupGuestBooking: (payload: GuestLookupPayload) =>
    apiClient.post<GuestBookingResponse>('/bookings/lookup', payload, {
      skipAuth: true,
      skipRefresh: true,
    }),

  cancelGuestBooking: (
    bookingCode: string,
    payload?: { reason?: string; guestManageToken?: string },
  ) =>
    apiClient.post<GuestBookingResponse>(
      `/bookings/${encodeURIComponent(bookingCode)}/cancel`,
      payload ?? {},
      { skipAuth: true, skipRefresh: true },
    ),
};
