import { useMutation, useQueryClient } from '@tanstack/react-query';
import { catalogApi, type GuestLookupPayload } from '../lib/catalog-api';

export function useGuestBookingLookupMutation() {
  return useMutation({
    mutationFn: (payload: GuestLookupPayload) => catalogApi.lookupGuestBooking(payload),
  });
}

export function useCancelGuestBookingMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ bookingCode, reason }: { bookingCode: string; reason?: string }) =>
      catalogApi.cancelGuestBooking(bookingCode, reason ? { reason } : undefined),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket-lookup'] });
      void queryClient.invalidateQueries({ queryKey: ['account'] });
    },
  });
}
