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
    mutationFn: ({
      bookingCode,
      reason,
      guestManageToken,
    }: {
      bookingCode: string;
      reason?: string;
      guestManageToken?: string;
    }) => {
      const payload: { reason?: string; guestManageToken?: string } = {};
      if (reason) payload.reason = reason;
      if (guestManageToken) payload.guestManageToken = guestManageToken;
      return catalogApi.cancelGuestBooking(
        bookingCode,
        Object.keys(payload).length > 0 ? payload : undefined,
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ticket-lookup'] });
      void queryClient.invalidateQueries({ queryKey: ['account'] });
    },
  });
}
