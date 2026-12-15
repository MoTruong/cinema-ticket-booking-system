import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bookingApi, type CreateBookingPayload, type HoldSeatsRequest } from '../lib/booking-api';

export const BOOKING_QUERY_KEYS = {
  seatMap: (showtimeId: string) => ['showtime', showtimeId, 'seats'] as const,
  concessions: (cinemaId?: string) => ['concessions', cinemaId ?? 'all'] as const,
};

export function useShowtimeSeatsQuery(showtimeId: string) {
  return useQuery({
    queryKey: BOOKING_QUERY_KEYS.seatMap(showtimeId),
    queryFn: () => bookingApi.getShowtimeSeatMap(showtimeId),
    enabled: showtimeId.length > 0,
    refetchInterval: 5_000,
    staleTime: 2_000,
  });
}

export function useHoldSeatsMutation(showtimeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: HoldSeatsRequest) => bookingApi.holdSeats(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: BOOKING_QUERY_KEYS.seatMap(showtimeId) });
    },
  });
}

export function useReleaseHoldMutation(showtimeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (holdToken: string) => bookingApi.releaseHold(holdToken),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: BOOKING_QUERY_KEYS.seatMap(showtimeId) });
    },
  });
}

export function useConcessionsQuery(cinemaId?: string) {
  return useQuery({
    queryKey: BOOKING_QUERY_KEYS.concessions(cinemaId),
    queryFn: () => bookingApi.getConcessions(cinemaId),
    staleTime: 5 * 60_000,
  });
}

export function useCreateBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateBookingPayload) => bookingApi.createBooking(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['account'] });
    },
  });
}
