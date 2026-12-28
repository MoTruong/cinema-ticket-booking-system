import type { Knex } from 'knex';
import { describe, expect, it } from 'vitest';
import { hashCheckoutToken, PaymentRepository } from '../src/payments/repository.js';
import type { PaymentRow } from '../src/payments/types.js';

interface DeliveryRecord {
  id: string;
  event_id: string;
  transaction_id: string;
  event_type: string;
  target_url: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'delivered' | 'failed';
  next_retry_at?: Date;
  created_at: Date;
}

function createInMemoryPaymentDb(
  initialPayments: PaymentRow[] = [],
  initialDeliveries: DeliveryRecord[] = [],
) {
  const payments: PaymentRow[] = [...initialPayments];
  const deliveries: DeliveryRecord[] = [...initialDeliveries];

  const db = ((table: string) => {
    let whereFilter: Record<string, unknown> = {};
    let whereNotFilter: Record<string, unknown> = {};

    const matches = (row: Record<string, unknown>) =>
      Object.entries(whereFilter).every(([key, val]) => row[key] === val) &&
      Object.entries(whereNotFilter).every(([key, val]) => row[key] !== val);

    if (table === 'payment_transactions') {
      const query = {
        where(filter: Record<string, unknown>) {
          whereFilter = { ...whereFilter, ...filter };
          return query;
        },
        forUpdate() {
          return query;
        },
        async first() {
          return payments.find((row) => matches(row as unknown as Record<string, unknown>));
        },
        insert(row: Record<string, unknown>) {
          const inserted: PaymentRow = {
            ...(row as unknown as PaymentRow),
            failure_reason: null,
            paid_at: null,
            completed_at: null,
            refunded_at: null,
            created_at: new Date(),
            updated_at: new Date(),
          };
          const dup = payments.some((p) => p.idempotency_key === inserted.idempotency_key);
          return {
            onConflict() {
              return {
                ignore() {
                  return {
                    async returning() {
                      if (dup) return [];
                      payments.push(inserted);
                      return [inserted];
                    },
                  };
                },
              };
            },
          };
        },
        update(patch: Record<string, unknown>) {
          return {
            async returning() {
              const target = payments.find((row) =>
                matches(row as unknown as Record<string, unknown>),
              );
              if (!target) return [];
              if (
                typeof patch.refund_idempotency_key === 'string' &&
                payments.some(
                  (p) =>
                    p.id !== target.id && p.refund_idempotency_key === patch.refund_idempotency_key,
                )
              ) {
                throw Object.assign(new Error('duplicate refund key'), {
                  code: '23505',
                  constraint: 'uq_payment_transactions_refund_idempotency_key',
                });
              }
              Object.assign(target, patch);
              return [target];
            },
          };
        },
      };
      return query;
    }

    if (table === 'webhook_deliveries') {
      const query = {
        where(filter: Record<string, unknown>) {
          whereFilter = { ...whereFilter, ...filter };
          return query;
        },
        whereNot(filter: Record<string, unknown>) {
          whereNotFilter = { ...whereNotFilter, ...filter };
          return query;
        },
        orderBy() {
          return query;
        },
        async first() {
          return deliveries.find((row) => matches(row as unknown as Record<string, unknown>));
        },
        insert(row: Record<string, unknown>) {
          const inserted: DeliveryRecord = {
            id: `delivery-${deliveries.length + 1}`,
            ...(row as Omit<DeliveryRecord, 'id' | 'created_at'>),
            created_at: new Date(),
          };
          deliveries.push(inserted);
          return {
            async returning() {
              return [{ id: inserted.id }];
            },
          };
        },
      };
      return query;
    }

    throw new Error(`Unexpected table ${table}`);
  }) as unknown as Knex;

  (db as unknown as { transaction: Knex['transaction'] }).transaction = (async (
    cb: (trx: Knex.Transaction) => Promise<unknown>,
  ) => cb(db as unknown as Knex.Transaction)) as Knex['transaction'];

  return { db, payments, deliveries };
}

describe('PaymentRepository.create expiresAt clamping', () => {
  const secret = 'test-checkout-secret-at-least-32-bytes';
  const fixedNow = new Date('2026-12-28T10:00:00.000Z');
  const baseInput = {
    bookingId: '825c5e20-0f85-46e4-8307-c25ba56818f4',
    bookingCode: 'CNM-8X4K2P9Q',
    amount: 210000,
    currency: 'VND' as const,
  };

  it('uses requested expiresAt when shorter than default TTL', async () => {
    const { db } = createInMemoryPaymentDb();
    const repo = new PaymentRepository(db, secret);
    const requested = '2026-12-28T10:05:00.000Z';

    const shortResult = await repo.create(
      { ...baseInput, expiresAt: requested },
      'idem-short-exp-002',
      'req-2',
      900,
      fixedNow,
    );
    expect(shortResult.kind).toBe('created');
    if (shortResult.kind === 'created') {
      expect(new Date(shortResult.payment.expires_at).toISOString()).toBe(requested);
    }
  });

  it('clamps requested expiresAt to default TTL when requested expiresAt exceeds TTL', async () => {
    const { db } = createInMemoryPaymentDb();
    const repo = new PaymentRepository(db, secret);
    const longerThanTtl = '2026-12-28T10:30:00.000Z';
    const expectedClamped = '2026-12-28T10:15:00.000Z';

    const result = await repo.create(
      { ...baseInput, expiresAt: longerThanTtl },
      'idem-long-exp-001',
      'req-1',
      900,
      fixedNow,
    );
    expect(result.kind).toBe('created');
    if (result.kind === 'created') {
      expect(new Date(result.payment.expires_at).toISOString()).toBe(expectedClamped);
    }
  });

  it('rejects expiresAt in the past or equal to now without inserting', async () => {
    const { db, payments } = createInMemoryPaymentDb();
    const repo = new PaymentRepository(db, secret);

    const past = await repo.create(
      { ...baseInput, expiresAt: '2026-12-28T09:59:59.000Z' },
      'idem-past-exp-001',
      'req-1',
      900,
      fixedNow,
    );
    expect(past).toEqual({ kind: 'invalid_expires_at' });

    const equalNow = await repo.create(
      { ...baseInput, expiresAt: fixedNow.toISOString() },
      'idem-equal-exp-001',
      'req-2',
      900,
      fixedNow,
    );
    expect(equalNow).toEqual({ kind: 'invalid_expires_at' });
    expect(payments).toHaveLength(0);
  });

  it('defaults expires_at to now + ttlSeconds when expiresAt is omitted and normalizes idempotent retries', async () => {
    const { db } = createInMemoryPaymentDb();
    const repo = new PaymentRepository(db, secret);

    const omitted = await repo.create(baseInput, 'idem-omitted-exp-001', 'req-1', 900, fixedNow);
    expect(omitted.kind).toBe('created');
    if (omitted.kind === 'created') {
      expect(new Date(omitted.payment.expires_at).toISOString()).toBe('2026-12-28T10:15:00.000Z');
    }

    const withOffset = await repo.create(
      { ...baseInput, expiresAt: '2026-12-28T17:10:00+07:00' },
      'idem-offset-exp-001',
      'req-2',
      900,
      fixedNow,
    );
    expect(withOffset.kind).toBe('created');
    const retryUtc = await repo.create(
      { ...baseInput, expiresAt: '2026-12-28T10:10:00.000Z' },
      'idem-offset-exp-001',
      'req-3',
      900,
      fixedNow,
    );
    expect(retryUtc.kind).toBe('existing');
  });

  it('returns existing or conflict for idempotent create retries even after expiresAt has passed', async () => {
    const { db, payments } = createInMemoryPaymentDb();
    const repo = new PaymentRepository(db, secret);
    const requested = '2026-12-28T10:05:00.000Z';

    const created = await repo.create(
      { ...baseInput, expiresAt: requested },
      'idem-past-retry-001',
      'req-1',
      900,
      fixedNow,
    );
    expect(created.kind).toBe('created');
    if (created.kind !== 'created') {
      throw new Error('Expected created payment');
    }

    const afterExpiry = new Date('2026-12-28T10:06:00.000Z');
    const idempotentRetry = await repo.create(
      { ...baseInput, expiresAt: requested },
      'idem-past-retry-001',
      'req-2',
      900,
      afterExpiry,
    );
    expect(idempotentRetry).toEqual({
      kind: 'existing',
      payment: created.payment,
      checkoutToken: created.checkoutToken,
    });

    const conflictRetry = await repo.create(
      { ...baseInput, amount: 220000, expiresAt: requested },
      'idem-past-retry-001',
      'req-3',
      900,
      afterExpiry,
    );
    expect(conflictRetry).toEqual({ kind: 'conflict' });

    const freshPast = await repo.create(
      { ...baseInput, expiresAt: requested },
      'idem-past-fresh-001',
      'req-4',
      900,
      afterExpiry,
    );
    expect(freshPast).toEqual({ kind: 'invalid_expires_at' });
    expect(payments).toHaveLength(1);
  });
});

describe('PaymentRepository.refund', () => {
  const secret = 'test-checkout-secret-at-least-32-bytes';
  const webhookUrl = 'http://api:3000/api/v1/internal/webhooks/payment';
  const makeRow = (overrides: Partial<PaymentRow> = {}): PaymentRow => ({
    id: '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
    booking_id: '825c5e20-0f85-46e4-8307-c25ba56818f4',
    booking_code: 'CNM-8X4K2P9Q',
    idempotency_key: 'create-payment-001',
    amount_vnd: 210000,
    currency: 'VND',
    provider: 'mock_gateway',
    status: 'succeeded',
    failure_reason: null,
    checkout_token_hash: 'hash',
    request_fingerprint: 'fp',
    request_id: 'req-0',
    expires_at: new Date(Date.now() + 600_000),
    paid_at: new Date('2026-12-28T10:01:00.000Z'),
    completed_at: new Date('2026-12-28T10:01:00.000Z'),
    refunded_at: null,
    refund_idempotency_key: null,
    refund_request_fingerprint: null,
    refund_reason: null,
    created_at: new Date('2026-12-28T10:00:00.000Z'),
    updated_at: new Date('2026-12-28T10:01:00.000Z'),
    ...overrides,
  });

  it('transitions succeeded payment to refunded and queues payment.refunded webhook', async () => {
    const { db, deliveries } = createInMemoryPaymentDb([makeRow()]);
    const repo = new PaymentRepository(db, secret);

    const res = await repo.refund(
      '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
      'refund-key-001',
      'req-refund-1',
      webhookUrl,
      'Customer cancelled',
    );
    expect(res.kind).toBe('refunded');
    if (res.kind === 'refunded') {
      expect(res.payment.status).toBe('refunded');
      expect(res.payment.refunded_at).toBeInstanceOf(Date);
      expect(res.payment.refund_reason).toBe('Customer cancelled');
      expect(deliveries).toHaveLength(1);
      expect(deliveries[0]?.event_type).toBe('payment.refunded');
      expect(deliveries[0]?.payload).toMatchObject({
        eventType: 'payment.refunded',
        transactionId: res.payment.id,
        bookingId: res.payment.booking_id,
        bookingCode: res.payment.booking_code,
        amountVnd: 210000,
        currency: 'VND',
        status: 'refunded',
        failureReason: 'Customer cancelled',
      });
    }
  });

  it('handles idempotent refund retries, reason conflicts, and different-key conflicts', async () => {
    const { db, deliveries } = createInMemoryPaymentDb([makeRow()]);
    const repo = new PaymentRepository(db, secret);

    const first = await repo.refund(
      '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
      'refund-key-001',
      'req-refund-1',
      webhookUrl,
      'Customer cancelled',
    );
    expect(first.kind).toBe('refunded');

    const retryPending = await repo.refund(
      '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
      'refund-key-001',
      'req-refund-2',
      webhookUrl,
      'Customer cancelled',
    );
    expect(retryPending.kind).toBe('existing');
    if (retryPending.kind === 'existing') {
      expect(retryPending.pendingDeliveryId).toBe(deliveries[0]?.id);
    }

    deliveries[0]!.status = 'delivered';
    const retryDelivered = await repo.refund(
      '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
      'refund-key-001',
      'req-refund-3',
      webhookUrl,
      'Customer cancelled',
    );
    expect(retryDelivered.kind).toBe('existing');
    if (retryDelivered.kind === 'existing') {
      expect(retryDelivered.pendingDeliveryId).toBeUndefined();
    }

    const mismatchReason = await repo.refund(
      '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
      'refund-key-001',
      'req-refund-4',
      webhookUrl,
      'Another reason',
    );
    expect(mismatchReason).toEqual({ kind: 'idempotency_conflict' });

    const differentKey = await repo.refund(
      '9b78b9f1-6b64-46f6-8d73-8e8dc93e5c91',
      'refund-key-002',
      'req-refund-5',
      webhookUrl,
      'Customer cancelled',
    );
    expect(differentKey.kind).toBe('invalid_state');
  });

  it('rejects non-succeeded statuses and expires overdue pending rows before returning invalid_state', async () => {
    const overduePending = makeRow({
      id: '11111111-1111-4111-8111-111111111111',
      status: 'pending',
      expires_at: new Date(Date.now() - 5_000),
    });
    const failedRow = makeRow({
      id: '22222222-2222-4222-8222-222222222222',
      status: 'failed',
    });
    const { db } = createInMemoryPaymentDb([overduePending, failedRow]);
    const repo = new PaymentRepository(db, secret);

    const notFound = await repo.refund(
      '33333333-3333-4333-8333-333333333333',
      'refund-key-404',
      'req-1',
      webhookUrl,
    );
    expect(notFound).toEqual({ kind: 'not_found' });

    const expiredRes = await repo.refund(overduePending.id, 'refund-key-exp', 'req-2', webhookUrl);
    expect(expiredRes.kind).toBe('invalid_state');
    if (expiredRes.kind === 'invalid_state') {
      expect(expiredRes.payment.status).toBe('expired');
    }

    const failedRes = await repo.refund(failedRow.id, 'refund-key-fail', 'req-3', webhookUrl);
    expect(failedRes.kind).toBe('invalid_state');
    if (failedRes.kind === 'invalid_state') {
      expect(failedRes.payment.status).toBe('failed');
    }
  });

  it('uses configured initialWebhookRetryGraceMs on checkout and refund outbox inserts', async () => {
    const repoGraceMs = 20_000;
    const token = 'a'.repeat(43);
    const pendingRow = makeRow({
      id: '44444444-4444-4444-8444-444444444444',
      status: 'pending',
      paid_at: null,
      completed_at: null,
      checkout_token_hash: hashCheckoutToken(token),
    });
    const { db, deliveries } = createInMemoryPaymentDb([pendingRow]);
    const repo = new PaymentRepository(db, secret, { initialWebhookRetryGraceMs: repoGraceMs });

    const checkoutRes = await repo.checkout(pendingRow.id, token, 'SUCCESS', 'req-co', webhookUrl);
    expect(checkoutRes.kind).toBe('updated');
    if (checkoutRes.kind !== 'updated') {
      throw new Error('Expected checkout update');
    }
    expect(deliveries[0]?.next_retry_at?.getTime()).toBe(
      checkoutRes.payment.completed_at!.getTime() + repoGraceMs,
    );

    const refundRes = await repo.refund(
      pendingRow.id,
      'refund-grace-001',
      'req-rf',
      webhookUrl,
      'Customer cancelled',
    );
    expect(refundRes.kind).toBe('refunded');
    if (refundRes.kind !== 'refunded') {
      throw new Error('Expected refund update');
    }
    expect(deliveries[1]?.next_retry_at?.getTime()).toBe(
      refundRes.payment.refunded_at!.getTime() + repoGraceMs,
    );
  });
});
