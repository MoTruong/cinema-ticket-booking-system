import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { PaymentWebhookPayload } from '@ctbs/shared';
import type { Knex } from 'knex';
import type { CreatePaymentInput, CheckoutOutcome } from './schemas.js';
import type { PaymentRow } from './types.js';

const outcomeStatus: Record<CheckoutOutcome, 'succeeded' | 'failed' | 'cancelled'> = {
  SUCCESS: 'succeeded',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
};

export const DEFAULT_EXPIRED_PAYMENT_SWEEP_BATCH_SIZE = 100;
export const INITIAL_WEBHOOK_RETRY_GRACE_MS = 10_000;

export const hashCheckoutToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');

const requestFingerprint = (input: CreatePaymentInput): string =>
  createHash('sha256')
    .update(
      `${input.bookingId}\n${input.bookingCode}\n${input.amount}\n${input.currency}\n${input.provider ?? 'mock_gateway'}${input.expiresAt !== undefined ? `\n${new Date(input.expiresAt).toISOString()}` : ''}`,
    )
    .digest('hex');

const refundRequestFingerprint = (paymentId: string, reason?: string): string =>
  createHash('sha256')
    .update(`${paymentId}\n${reason ?? ''}`, 'utf8')
    .digest('hex');

export type CreatePaymentResult =
  | { kind: 'created'; payment: PaymentRow; checkoutToken: string }
  | { kind: 'existing'; payment: PaymentRow; checkoutToken: string }
  | { kind: 'conflict' }
  | { kind: 'invalid_expires_at' };

export type CheckoutResult =
  | { kind: 'updated'; payment: PaymentRow; deliveryId: string }
  | { kind: 'existing'; payment: PaymentRow; pendingDeliveryId?: string }
  | { kind: 'conflict'; payment: PaymentRow }
  | { kind: 'expired'; payment: PaymentRow }
  | { kind: 'booking_already_paid'; payment: PaymentRow }
  | { kind: 'not_found' };

export type RefundResult =
  | { kind: 'refunded'; payment: PaymentRow; deliveryId: string }
  | { kind: 'existing'; payment: PaymentRow; pendingDeliveryId?: string }
  | { kind: 'invalid_state'; payment: PaymentRow }
  | { kind: 'idempotency_conflict' }
  | { kind: 'not_found' };

export interface PaymentRepositoryOptions {
  initialWebhookRetryGraceMs?: number;
}

export class PaymentRepository {
  private readonly initialWebhookRetryGraceMs: number;

  constructor(
    private readonly db: Knex,
    private readonly checkoutSecret: string,
    options: PaymentRepositoryOptions = {},
  ) {
    this.initialWebhookRetryGraceMs =
      options.initialWebhookRetryGraceMs ?? INITIAL_WEBHOOK_RETRY_GRACE_MS;
  }

  private tokenFor(paymentId: string, idempotencyKey: string): string {
    return createHmac('sha256', this.checkoutSecret)
      .update(`checkout:v1:${paymentId}.${idempotencyKey}`, 'utf8')
      .digest('base64url');
  }

  private async findPendingDeliveryId(
    trx: Knex.Transaction,
    transactionId: string,
    eventType: PaymentWebhookPayload['eventType'],
  ): Promise<string | undefined> {
    const undelivered = await trx('webhook_deliveries')
      .where({ transaction_id: transactionId, event_type: eventType })
      .whereNot({ status: 'delivered' })
      .orderBy('created_at', 'desc')
      .first<{ id: string }>();
    return undelivered?.id;
  }

  async create(
    input: CreatePaymentInput,
    idempotencyKey: string,
    requestId: string,
    ttlSeconds: number,
    now?: Date,
  ): Promise<CreatePaymentResult> {
    let requestedExpiresAtMs: number | undefined;
    if (input.expiresAt !== undefined) {
      requestedExpiresAtMs = Date.parse(input.expiresAt);
      if (!Number.isFinite(requestedExpiresAtMs)) {
        return { kind: 'invalid_expires_at' };
      }
    }

    const fingerprint = requestFingerprint(input);
    return this.db.transaction(async (trx) => {
      const existing = await trx<PaymentRow>('payment_transactions')
        .where({ idempotency_key: idempotencyKey })
        .first();
      if (existing) {
        return existing.request_fingerprint === fingerprint
          ? {
              kind: 'existing',
              payment: existing,
              checkoutToken: this.tokenFor(existing.id, idempotencyKey),
            }
          : { kind: 'conflict' };
      }

      const nowMs = (now ?? new Date()).getTime();
      const maxExpiresAtMs = nowMs + ttlSeconds * 1000;
      let effectiveExpiresAt: Date;
      if (requestedExpiresAtMs !== undefined) {
        if (requestedExpiresAtMs <= nowMs) {
          return { kind: 'invalid_expires_at' };
        }
        effectiveExpiresAt = new Date(Math.min(maxExpiresAtMs, requestedExpiresAtMs));
      } else {
        effectiveExpiresAt = new Date(maxExpiresAtMs);
      }

      const paymentId = randomUUID();
      const checkoutToken = this.tokenFor(paymentId, idempotencyKey);
      const expiresAt = effectiveExpiresAt;
      const provider = input.provider ?? 'mock_gateway';
      const [payment] = await trx<PaymentRow>('payment_transactions')
        .insert({
          id: paymentId,
          booking_id: input.bookingId,
          booking_code: input.bookingCode,
          idempotency_key: idempotencyKey,
          amount_vnd: input.amount,
          currency: input.currency,
          provider,
          status: 'pending',
          request_fingerprint: fingerprint,
          expires_at: expiresAt,
          checkout_token_hash: hashCheckoutToken(checkoutToken),
          request_id: requestId,
        })
        .onConflict('idempotency_key')
        .ignore()
        .returning('*');
      if (payment) {
        return { kind: 'created', payment: payment!, checkoutToken };
      }
      const raced = await trx<PaymentRow>('payment_transactions')
        .where({ idempotency_key: idempotencyKey })
        .first();
      if (raced && raced.request_fingerprint === fingerprint) {
        return {
          kind: 'existing',
          payment: raced,
          checkoutToken: this.tokenFor(raced.id, idempotencyKey),
        };
      }
      return { kind: 'conflict' };
    });
  }

  async getById(id: string): Promise<PaymentRow | undefined> {
    return this.db.transaction(async (trx) => {
      const payment = await trx<PaymentRow>('payment_transactions')
        .where({ id })
        .forUpdate()
        .first();
      if (payment?.status === 'pending' && new Date(payment.expires_at).getTime() <= Date.now()) {
        const [expired] = await trx<PaymentRow>('payment_transactions')
          .where({ id, status: 'pending' })
          .update({ status: 'expired', completed_at: new Date(), updated_at: new Date() })
          .returning('*');
        return expired ?? { ...payment, status: 'expired', completed_at: new Date() };
      }
      return payment;
    });
  }

  async expireOverduePending(options: { now?: Date; batchSize?: number } = {}): Promise<number> {
    const nowIso = (options.now ?? new Date()).toISOString();
    const batchSize = options.batchSize ?? DEFAULT_EXPIRED_PAYMENT_SWEEP_BATCH_SIZE;
    const result = await this.db.raw<{ rows?: Array<{ expired_count?: number | string }> }>(
      `
        WITH overdue_payments AS (
          SELECT id
          FROM payment_transactions
          WHERE status = 'pending'
            AND expires_at <= ?
          ORDER BY expires_at ASC, id ASC
          LIMIT ?
          FOR UPDATE SKIP LOCKED
        ),
        updated_payments AS (
          UPDATE payment_transactions AS pt
          SET status = 'expired',
              completed_at = COALESCE(pt.completed_at, NOW()),
              updated_at = NOW()
          FROM overdue_payments AS op
          WHERE pt.id = op.id
            AND pt.status = 'pending'
          RETURNING pt.id
        )
        SELECT COUNT(*)::int AS expired_count FROM updated_payments
      `,
      [nowIso, batchSize],
    );
    return Number(result.rows?.[0]?.expired_count ?? 0);
  }

  async checkout(
    id: string,
    checkoutToken: string,
    outcome: CheckoutOutcome,
    requestId: string,
    targetUrl: string,
  ): Promise<CheckoutResult> {
    try {
      return await this.db.transaction(async (trx) => {
        const payment = await trx<PaymentRow>('payment_transactions')
          .where({ id, checkout_token_hash: hashCheckoutToken(checkoutToken) })
          .forUpdate()
          .first();
        if (!payment) return { kind: 'not_found' };
        const desired = outcomeStatus[outcome];
        if (payment.status === 'pending' && new Date(payment.expires_at).getTime() <= Date.now()) {
          const [expired] = await trx<PaymentRow>('payment_transactions')
            .where({ id, status: 'pending' })
            .update({ status: 'expired', completed_at: new Date(), updated_at: new Date() })
            .returning('*');
          return { kind: 'expired', payment: expired! };
        }
        if (payment.status !== 'pending') {
          if (payment.status === 'expired') return { kind: 'expired', payment };
          if (payment.status === desired) {
            const pendingDeliveryId = await this.findPendingDeliveryId(
              trx,
              payment.id,
              `payment.${desired}`,
            );
            return pendingDeliveryId
              ? { kind: 'existing', payment, pendingDeliveryId }
              : { kind: 'existing', payment };
          }
          return { kind: 'conflict', payment };
        }

        const completedAt = new Date();
        const [updated] = await trx<PaymentRow>('payment_transactions')
          .where({ id, status: 'pending' })
          .update({
            status: desired,
            failure_reason: desired === 'failed' ? 'simulated_failure' : null,
            paid_at: desired === 'succeeded' ? completedAt : null,
            completed_at: completedAt,
            updated_at: completedAt,
            request_id: requestId,
          })
          .returning('*');
        if (!updated) throw new Error('Atomic payment transition failed');

        const eventId = randomUUID();
        const eventType: PaymentWebhookPayload['eventType'] = `payment.${desired}`;
        const payload = {
          eventId,
          eventType,
          transactionId: updated.id,
          bookingId: updated.booking_id,
          bookingCode: updated.booking_code,
          amountVnd: updated.amount_vnd,
          currency: 'VND',
          provider: updated.provider,
          status: desired,
          occurredAt: completedAt.toISOString(),
          failureReason: updated.failure_reason,
        } satisfies PaymentWebhookPayload;
        const [delivery] = await trx('webhook_deliveries')
          .insert({
            event_id: eventId,
            transaction_id: updated.id,
            event_type: `payment.${desired}`,
            target_url: targetUrl,
            payload,
            status: 'pending',
            next_retry_at: new Date(completedAt.getTime() + this.initialWebhookRetryGraceMs),
          })
          .returning(['id']);
        return { kind: 'updated', payment: updated, deliveryId: delivery!.id as string };
      });
    } catch (error) {
      const pgError = error as { code?: string; constraint?: string };
      if (
        pgError.code === '23505' &&
        pgError.constraint === 'uq_payment_transactions_booking_succeeded'
      ) {
        const payment = await this.db<PaymentRow>('payment_transactions').where({ id }).first();
        if (payment) return { kind: 'booking_already_paid', payment };
      }
      throw error;
    }
  }

  async refund(
    id: string,
    idempotencyKey: string,
    requestId: string,
    targetUrl: string,
    reason?: string,
  ): Promise<RefundResult> {
    const fingerprint = refundRequestFingerprint(id, reason);
    try {
      return await this.db.transaction(async (trx) => {
        const payment = await trx<PaymentRow>('payment_transactions')
          .where({ id })
          .forUpdate()
          .first();
        if (!payment) return { kind: 'not_found' };

        if (payment.status === 'pending' && new Date(payment.expires_at).getTime() <= Date.now()) {
          const now = new Date();
          const [expired] = await trx<PaymentRow>('payment_transactions')
            .where({ id, status: 'pending' })
            .update({ status: 'expired', completed_at: now, updated_at: now })
            .returning('*');
          return {
            kind: 'invalid_state',
            payment: expired ?? { ...payment, status: 'expired', completed_at: now },
          };
        }

        if (payment.status === 'refunded') {
          if (payment.refund_idempotency_key === idempotencyKey) {
            if (payment.refund_request_fingerprint === fingerprint) {
              const pendingDeliveryId = await this.findPendingDeliveryId(
                trx,
                payment.id,
                'payment.refunded',
              );
              return pendingDeliveryId
                ? { kind: 'existing', payment, pendingDeliveryId }
                : { kind: 'existing', payment };
            }
            return { kind: 'idempotency_conflict' };
          }
          return { kind: 'invalid_state', payment };
        }

        if (payment.status !== 'succeeded') {
          return { kind: 'invalid_state', payment };
        }

        const refundedAt = new Date();
        const [updated] = await trx<PaymentRow>('payment_transactions')
          .where({ id, status: 'succeeded' })
          .update({
            status: 'refunded',
            refunded_at: refundedAt,
            refund_idempotency_key: idempotencyKey,
            refund_request_fingerprint: fingerprint,
            refund_reason: reason ?? null,
            updated_at: refundedAt,
            request_id: requestId,
          })
          .returning('*');
        if (!updated) throw new Error('Atomic refund transition failed');

        const eventId = randomUUID();
        const payload = {
          eventId,
          eventType: 'payment.refunded',
          transactionId: updated.id,
          bookingId: updated.booking_id,
          bookingCode: updated.booking_code,
          amountVnd: updated.amount_vnd,
          currency: 'VND',
          provider: updated.provider,
          status: 'refunded',
          occurredAt: refundedAt.toISOString(),
          failureReason: updated.refund_reason ?? null,
        } satisfies PaymentWebhookPayload;

        const [delivery] = await trx('webhook_deliveries')
          .insert({
            event_id: eventId,
            transaction_id: updated.id,
            event_type: 'payment.refunded',
            target_url: targetUrl,
            payload,
            status: 'pending',
            next_retry_at: new Date(refundedAt.getTime() + this.initialWebhookRetryGraceMs),
          })
          .returning(['id']);
        return { kind: 'refunded', payment: updated, deliveryId: delivery!.id as string };
      });
    } catch (error) {
      const pgError = error as { code?: string; constraint?: string };
      if (
        pgError.code === '23505' &&
        pgError.constraint === 'uq_payment_transactions_refund_idempotency_key'
      ) {
        return { kind: 'idempotency_conflict' };
      }
      throw error;
    }
  }
}
