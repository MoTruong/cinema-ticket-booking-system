const PROVIDERS = ['mock_vnpay', 'mock_momo', 'mock_card', 'mock_gateway'];

const EVENT_TYPE_BY_STATUS = {
  succeeded: 'payment.succeeded',
  refunded: 'payment.refunded',
  failed: 'payment.failed',
  cancelled: 'payment.cancelled',
};

function demoTxId(seq) {
  return `aaaaaaaa-1111-4111-8111-aaaa00${String(seq).padStart(6, '0')}`;
}

function demoWebhookId(seq) {
  return `bbbbbbbb-1111-4111-8111-bbbb00${String(seq).padStart(6, '0')}`;
}

function demoEventId(seq) {
  return `cccccccc-1111-4111-8111-cccc00${String(seq).padStart(6, '0')}`;
}

function demoBookingId(seq) {
  return `99999999-9999-4999-8999-999900${String(seq).padStart(6, '0')}`;
}

function demoBookingCode(seq) {
  return `CNM-DM${String(seq).padStart(4, '0')}`;
}

/**
 * Build 30 deterministic historical payment transactions + webhook delivery records.
 * Avoids `pending` status so the background expiration sweeper never mutates seeded rows.
 * @param {Date} [referenceNow=new Date()]
 */
export function buildDemoPaymentSeeds(referenceNow = new Date()) {
  const transactions = [];
  const webhooks = [];

  for (let seq = 1; seq <= 30; seq += 1) {
    const provider = PROVIDERS[(seq - 1) % PROVIDERS.length];
    const status =
      seq <= 24 ? 'succeeded' : seq <= 26 ? 'refunded' : seq <= 28 ? 'failed' : 'cancelled';
    const amountVnd = 150000 + (seq % 7) * 45000;
    const createdAt = new Date(referenceNow.getTime() - (35 - seq) * 24 * 60 * 60 * 1000);
    const expiresAt = new Date(createdAt.getTime() + 15 * 60 * 1000);
    const completedAt = new Date(createdAt.getTime() + 2 * 60 * 1000);
    const paidAt = status === 'succeeded' || status === 'refunded' ? completedAt : null;
    const refundedAt =
      status === 'refunded' ? new Date(completedAt.getTime() + 60 * 60 * 1000) : null;
    const txId = demoTxId(seq);
    const bookingId = demoBookingId(seq);
    const bookingCode = demoBookingCode(seq);
    const eventId = demoEventId(seq);
    const eventType = EVENT_TYPE_BY_STATUS[status];

    transactions.push({
      id: txId,
      booking_id: bookingId,
      booking_code: bookingCode,
      idempotency_key: `demo-pay-idem-${String(seq).padStart(4, '0')}`,
      amount_vnd: amountVnd,
      currency: 'VND',
      provider,
      status,
      failure_reason: status === 'failed' ? 'Ngân hàng giả lập từ chối giao dịch (demo)' : null,
      return_url: `http://localhost:5173/bookings/result/${bookingCode}`,
      expires_at: expiresAt.toISOString(),
      paid_at: paidAt ? paidAt.toISOString() : null,
      refunded_at: refundedAt ? refundedAt.toISOString() : null,
      completed_at: completedAt.toISOString(),
      checkout_token_hash: null,
      request_fingerprint: null,
      request_id: `req-demo-pay-${String(seq).padStart(4, '0')}`,
      created_at: createdAt.toISOString(),
      updated_at: (refundedAt ?? completedAt).toISOString(),
    });

    webhooks.push({
      id: demoWebhookId(seq),
      event_id: eventId,
      transaction_id: txId,
      event_type: eventType,
      target_url: 'http://api:3000/api/v1/webhooks/payment',
      payload: {
        eventId,
        eventType,
        transactionId: txId,
        bookingId,
        bookingCode,
        amountVnd,
        currency: 'VND',
        provider,
        status,
        occurredAt: (refundedAt ?? completedAt).toISOString(),
      },
      status: 'delivered',
      attempt_count: 1,
      last_http_status: 200,
      last_error: null,
      next_retry_at: null,
      delivered_at: new Date((refundedAt ?? completedAt).getTime() + 1500).toISOString(),
      created_at: (refundedAt ?? completedAt).toISOString(),
    });
  }

  return { transactions, webhooks };
}

/**
 * Seed deterministic historical payment transactions & delivered webhooks (idempotent).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const { transactions, webhooks } = buildDemoPaymentSeeds();
  await knex('payment_transactions').insert(transactions).onConflict('id').ignore();
  await knex('webhook_deliveries').insert(webhooks).onConflict('event_id').ignore();
}
