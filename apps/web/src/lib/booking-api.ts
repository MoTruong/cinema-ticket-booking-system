import { apiClient } from './api-client';
import type { SeatType } from '../contexts/booking-reducer';

export interface ShowtimeSeatItem {
  seatId: string;
  rowLabel: string;
  seatNumber: number;
  seatCode: string;
  gridRow: number;
  gridCol: number;
  seatType: SeatType;
  pairGroupCode: string | null;
  status: 'available' | 'held' | 'sold';
  heldByCurrentSession?: boolean;
  priceVnd?: number;
  unitPriceVnd?: number;
}

export interface ShowtimeSeatMapResponse {
  showtimeId: string;
  seats: ShowtimeSeatItem[];
}

export interface HoldSeatsRequest {
  showtimeId: string;
  seatIds: string[];
}

export interface HoldSeatsResponse {
  holdToken: string;
  expiresAt: string;
  seatIds: string[];
}

export interface ApiConcessionItem {
  id: string;
  name: string;
  description?: string | null;
  priceVnd: number;
  imageUrl?: string | null;
  isActive?: boolean;
}

export interface CreateBookingPayload {
  showtimeId: string;
  holdToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  concessions?: Array<{ concessionItemId: string; quantity: number }>;
  paymentProvider?: 'mock_gateway' | 'sepay';
}

export interface CreateBookingResponse {
  bookingCode: string;
  status: string;
  totalAmountVnd: number;
  paymentSessionId?: string;
  paymentUrl?: string;
  paymentCheckoutToken?: string | null;
}

export const bookingApi = {
  getShowtimeSeatMap: (showtimeId: string) =>
    apiClient.get<ShowtimeSeatMapResponse>(`/showtimes/${encodeURIComponent(showtimeId)}/seats`, {
      skipAuth: true,
    }),

  holdSeats: (payload: HoldSeatsRequest) =>
    apiClient.post<HoldSeatsResponse>('/seat-holds', payload),

  releaseHold: (holdToken: string) =>
    apiClient.delete<void>(`/seat-holds/${encodeURIComponent(holdToken)}`),

  getConcessions: async (): Promise<ApiConcessionItem[]> => {
    const raw = await apiClient.get<
      { data?: ApiConcessionItem[]; items?: ApiConcessionItem[] } | ApiConcessionItem[]
    >('/concessions', { skipAuth: true });
    if (Array.isArray(raw)) return raw;
    return raw.data ?? raw.items ?? [];
  },

  createBooking: async (payload: CreateBookingPayload): Promise<CreateBookingResponse> => {
    const raw = await apiClient.post<
      | {
        booking?: { bookingCode: string; status: string; totalAmountVnd: number };
        paymentUrl?: string | null;
        paymentCheckoutToken?: string | null;
        data?: CreateBookingResponse;
      }
      | CreateBookingResponse
    >('/bookings', payload);
    if ('booking' in raw && raw.booking) {
      return {
        bookingCode: raw.booking.bookingCode,
        status: raw.booking.status,
        totalAmountVnd: raw.booking.totalAmountVnd,
        paymentUrl: raw.paymentUrl ?? undefined,
        paymentCheckoutToken: raw.paymentCheckoutToken ?? null,
      };
    }
    return 'data' in raw && raw.data ? raw.data : (raw as CreateBookingResponse);
  },

  completePaymentCheckout: async (
    paymentUrl: string,
    paymentCheckoutToken: string,
    outcome: 'SUCCESS' | 'FAILED' | 'CANCELLED' = 'SUCCESS',
  ): Promise<void> => {
    const parsedUrl = new URL(paymentUrl, window.location.origin);
    if (parsedUrl.hostname === 'payment') {
      parsedUrl.hostname = window.location.hostname || 'localhost';
    }
    const res = await fetch(parsedUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${paymentCheckoutToken}`,
      },
      body: JSON.stringify({ outcome }),
    });
    if (!res.ok) {
      throw new Error(`Payment checkout failed (${res.status})`);
    }
  },
};
