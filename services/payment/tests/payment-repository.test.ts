import type { Knex } from 'knex';
import { describe, expect, it } from 'vitest';
import { PaymentRepository } from '../src/payments/repository.js';
import type { PaymentRow } from '../src/payments/types.js';

function createInMemoryPaymentDb() {
  const payments: PaymentRow[] = [];

  const db = ((table: string) => {
    if (table !== 'payment_transactions') {
      throw new Error(`Unexpected table ${table}`);
    }
    let whereFilter: Record<string, unknown> = {};
    const query = {
      where(filter: Record<string, unknown>) {
        whereFilter = { ...whereFilter, ...filter };
        return query;
      },
      forUpdate() {
        return query;
      },
      async first() {
        return payments.find((row) =>
          Object.entries(whereFilter).every(([key, val]) => row[key as keyof PaymentRow] === val),
        );
      },
      insert(row: Record<string, unknown>) {
        const inserted: PaymentRow = {
          ...(row as unknown as PaymentRow),
          failure_reason: null,
          paid_at: null,
          completed_at: null,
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
    };
    return query;
  }) as unknown as Knex;

  (db as unknown as { transaction: Knex['transaction'] }).transaction = (async (
    cb: (trx: Knex.Transaction) => Promise<unknown>,
  ) => cb(db as unknown as Knex.Transaction)) as Knex['transaction'];

  return { db, payments };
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
});
