import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { staffApi } from '@/lib/staff-api';

export const STAFF_KEYS = {
  cinemas: ['staff', 'cinemas'] as const,
  showtimes: (cinemaId: string, date: string) => ['staff', 'showtimes', cinemaId, date] as const,
  showtime: (id: string) => ['staff', 'showtime', id] as const,
  attendees: (id: string) => ['staff', 'attendees', id] as const,
};

export function useStaffCinemas(enabled: boolean) {
  return useQuery({
    queryKey: STAFF_KEYS.cinemas,
    queryFn: staffApi.listCinemas,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useStaffShowtimes(cinemaId: string, date: string) {
  return useQuery({
    queryKey: STAFF_KEYS.showtimes(cinemaId, date),
    queryFn: () => staffApi.listShowtimes(cinemaId, date),
    enabled: Boolean(cinemaId),
  });
}

export function useStaffShowtime(id: string) {
  return useQuery({
    queryKey: STAFF_KEYS.showtime(id),
    queryFn: () => staffApi.getShowtime(id),
    enabled: Boolean(id),
  });
}

export function useShowtimeAttendees(
  id: string,
  params: { q: string; status: string; page: number; pageSize: number },
) {
  return useQuery({
    queryKey: [...STAFF_KEYS.attendees(id), params],
    queryFn: () => staffApi.listAttendees(id, params),
    enabled: Boolean(id),
  });
}

export function useCheckInTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ showtimeId, ticketQrCode }: { showtimeId: string; ticketQrCode: string }) =>
      staffApi.checkIn(showtimeId, ticketQrCode),
    onSuccess: (_ticket, input) =>
      queryClient.invalidateQueries({ queryKey: STAFF_KEYS.attendees(input.showtimeId) }),
  });
}
