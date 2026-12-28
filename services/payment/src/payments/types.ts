import type { PaymentProvider } from '@ctbs/shared';

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'EXPIRED' | 'REFUNDED';
export type StoredPaymentStatus =
  'pending' | 'succeeded' | 'failed' | 'cancelled' | 'expired' | 'refunded';

export interface PaymentRow {
  id: string;
  booking_id: string;
  booking_code: string;
  idempotency_key: string;
  amount_vnd: number;
  currency: string;
  provider: PaymentProvider;
  status: StoredPaymentStatus;
  failure_reason: string | null;
  checkout_token_hash: string | null;
  request_fingerprint: string | null;
  request_id: string | null;
  expires_at: Date | string;
  paid_at: Date | string | null;
  completed_at: Date | string | null;
  refunded_at?: Date | string | null;
  refund_idempotency_key?: string | null;
  refund_request_fingerprint?: string | null;
  refund_reason?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export const toPublicStatus = (status: StoredPaymentStatus): PaymentStatus => {
  const statuses: Record<StoredPaymentStatus, PaymentStatus> = {
    pending: 'PENDING',
    succeeded: 'SUCCESS',
    failed: 'FAILED',
    cancelled: 'CANCELLED',
    expired: 'EXPIRED',
    refunded: 'REFUNDED',
  };
  return statuses[status];
};

export function toPaymentDto(row: PaymentRow) {
  return {
    paymentId: row.id,
    bookingId: row.booking_id,
    bookingCode: row.booking_code,
    amount: row.amount_vnd,
    currency: row.currency,
    provider: row.provider,
    status: toPublicStatus(row.status),
    expiresAt: new Date(row.expires_at).toISOString(),
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    refundedAt: row.refunded_at ? new Date(row.refunded_at).toISOString() : null,
  };
}
