import { Badge, type BadgeProps } from '@/components/ui/badge';
import type { SeatType } from '@/contexts/booking-reducer';
import {
  toCustomerBooking,
  toGuestBooking,
  type BookingStatus,
  type CustomerBooking,
  type ShowtimeSummaryMeta,
} from '@/lib/booking-mappers';

export {
  toCustomerBooking,
  toGuestBooking,
  type BookingStatus,
  type CustomerBooking,
  type ShowtimeSummaryMeta,
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận',
  cancelled: 'Đã hủy',
  expired: 'Hết hạn',
  refunded: 'Đã hoàn tiền',
};

const STATUS_VARIANT: Record<BookingStatus, BadgeProps['variant']> = {
  pending_payment: 'secondary',
  confirmed: 'default',
  cancelled: 'outline',
  expired: 'outline',
  refunded: 'outline',
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{BOOKING_STATUS_LABELS[status]}</Badge>;
}

export const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Đôi',
};
