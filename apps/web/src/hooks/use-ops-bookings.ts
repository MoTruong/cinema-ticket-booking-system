import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { opsBookingsApi, type OpsBookingsQueryParams } from '@/lib/ops-bookings-api';

export const OPS_BOOKINGS_KEYS = {
  all: ['ops', 'bookings'] as const,
  list: (params: OpsBookingsQueryParams) => ['ops', 'bookings', 'list', params] as const,
  detail: (bookingCode: string) => ['ops', 'bookings', 'detail', bookingCode] as const,
};

export function useOpsBookingsQuery(params: OpsBookingsQueryParams, enabled = true) {
  return useQuery({
    queryKey: OPS_BOOKINGS_KEYS.list(params),
    queryFn: () => opsBookingsApi.listBookings(params),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useOpsBookingDetailQuery(bookingCode: string) {
  return useQuery({
    queryKey: OPS_BOOKINGS_KEYS.detail(bookingCode),
    queryFn: () => opsBookingsApi.getBookingDetail(bookingCode),
    enabled: bookingCode.length > 0,
  });
}
