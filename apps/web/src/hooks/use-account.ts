import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth-context';
import {
  authApi,
  type CancelBookingPayload,
  type ChangePasswordPayload,
  type UpdateProfilePayload,
} from '@/lib/auth-api';

export const ACCOUNT_QUERY_KEYS = {
  all: ['account'] as const,
  me: () => ['account', 'me'] as const,
  bookings: (params?: { page?: number; limit?: number; status?: string }) =>
    ['account', 'bookings', params ?? {}] as const,
  bookingDetail: (bookingCode: string) => ['account', 'booking', bookingCode] as const,
};

export function useAccountProfileQuery() {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: ACCOUNT_QUERY_KEYS.me(),
    queryFn: () => authApi.getMe(),
    enabled: isAuthenticated,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  const { updateUser } = useAuth();

  return useMutation({
    mutationFn: (payload: UpdateProfilePayload) => authApi.updateProfile(payload),
    onSuccess: (updatedUser) => {
      updateUser(updatedUser);
      queryClient.setQueryData(ACCOUNT_QUERY_KEYS.me(), updatedUser);
    },
  });
}

/**
 * Changes password and clears the current in-memory session so user re-authenticates
 * (backend revokes all prior refresh token families).
 */
export function useChangePasswordMutation() {
  const queryClient = useQueryClient();
  const { clearSession } = useAuth();

  return useMutation({
    mutationFn: (payload: ChangePasswordPayload) => authApi.changePassword(payload),
    onSuccess: () => {
      clearSession();
      queryClient.removeQueries({ queryKey: ACCOUNT_QUERY_KEYS.all });
    },
  });
}

export function useMyBookingsQuery(params?: { page?: number; limit?: number; status?: string }) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: ACCOUNT_QUERY_KEYS.bookings(params),
    queryFn: () => authApi.getMyBookings(params),
    enabled: isAuthenticated,
  });
}

export function useMyBookingDetailQuery(bookingCode: string) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: ACCOUNT_QUERY_KEYS.bookingDetail(bookingCode),
    queryFn: () => authApi.getMyBookingDetail(bookingCode),
    enabled: isAuthenticated && bookingCode.length > 0,
  });
}

export function useCancelMyBookingMutation(bookingCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload?: CancelBookingPayload) => authApi.cancelMyBooking(bookingCode, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ACCOUNT_QUERY_KEYS.all });
    },
  });
}
