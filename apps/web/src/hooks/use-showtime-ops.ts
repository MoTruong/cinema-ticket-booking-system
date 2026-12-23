import type { CreateShowtimeRequest, ShowtimeStatus } from '@ctbs/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { showtimeOpsApi, type OpsShowtimeQueryParams } from '@/lib/showtime-ops-api';

export const SHOWTIME_OPS_KEYS = {
  all: ['ops', 'showtimes'] as const,
  list: (params: OpsShowtimeQueryParams) => ['ops', 'showtimes', params] as const,
  screens: (cinemaId: string) => ['ops', 'cinemas', cinemaId, 'screens'] as const,
};

export function useOpsShowtimesQuery(params: OpsShowtimeQueryParams, enabled = true) {
  return useQuery({
    queryKey: SHOWTIME_OPS_KEYS.list(params),
    queryFn: () => showtimeOpsApi.listShowtimes(params),
    enabled,
  });
}

export function useCinemaScreensQuery(cinemaId: string) {
  return useQuery({
    queryKey: SHOWTIME_OPS_KEYS.screens(cinemaId),
    queryFn: () => showtimeOpsApi.listCinemaScreens(cinemaId),
    enabled: cinemaId.length > 0,
    staleTime: 5 * 60_000,
  });
}

export function useCreateShowtimeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateShowtimeRequest) => showtimeOpsApi.createShowtime(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SHOWTIME_OPS_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['showtimes'] });
    },
  });
}

export function useUpdateShowtimeStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ showtimeId, status }: { showtimeId: string; status: ShowtimeStatus }) =>
      showtimeOpsApi.updateShowtimeStatus(showtimeId, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SHOWTIME_OPS_KEYS.all });
      void queryClient.invalidateQueries({ queryKey: ['showtimes'] });
    },
  });
}
