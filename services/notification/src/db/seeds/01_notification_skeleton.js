const DEMO_RECIPIENTS = [
  'customer@cinema.local',
  'customer2@cinema.local',
  'customer3@cinema.local',
  'customer4@cinema.local',
  'customer5@cinema.local',
  'customer6@cinema.local',
  'customer7@cinema.local',
  'customer8@cinema.local',
  'customer9@cinema.local',
  'customer10@cinema.local',
];

function demoLogId(seq) {
  return `dddddddd-1111-4111-8111-dddd00${String(seq).padStart(6, '0')}`;
}

function demoEventId(seq) {
  return `eeeeeeee-1111-4111-8111-eeee00${String(seq).padStart(6, '0')}`;
}

function demoBookingId(seq) {
  return `99999999-9999-4999-8999-999900${String(seq).padStart(6, '0')}`;
}

function demoBookingCode(seq) {
  return `CNM-DM${String(seq).padStart(4, '0')}`;
}

function demoUserId(idx) {
  return `33333333-3333-4333-8333-3333333333${String(idx).padStart(2, '0')}`;
}

/**
 * Build 30 deterministic notification log rows representing sent emails (idempotent).
 * @param {Date} [referenceNow=new Date()]
 */
export function buildDemoNotificationLogs(referenceNow = new Date()) {
  const logs = [];

  // 20 booking_ticket emails
  for (let seq = 1; seq <= 20; seq += 1) {
    const email = DEMO_RECIPIENTS[(seq - 1) % DEMO_RECIPIENTS.length];
    const bookingCode = demoBookingCode(seq);
    const createdAt = new Date(referenceNow.getTime() - (30 - seq) * 24 * 60 * 60 * 1000);
    const sentAt = new Date(createdAt.getTime() + 2500);
    logs.push({
      id: demoLogId(seq),
      event_id: demoEventId(seq),
      request_id: `req-demo-ntf-${String(seq).padStart(4, '0')}`,
      notification_type: 'booking_ticket',
      recipient_email: email,
      subject: `[AURA Cinema] Vé điện tử xác nhận — ${bookingCode}`,
      reference_id: demoBookingId(seq),
      status: 'sent',
      attempt_count: 1,
      provider_message_id: `<demo-msg-${String(seq).padStart(4, '0')}@aura-cinema.local>`,
      error_message: null,
      sent_at: sentAt.toISOString(),
      created_at: createdAt.toISOString(),
      updated_at: sentAt.toISOString(),
    });
  }

  // 5 booking_cancelled emails
  for (let i = 0; i < 5; i += 1) {
    const seq = 21 + i;
    const bookingSeq = 89 + i;
    const email = DEMO_RECIPIENTS[i % DEMO_RECIPIENTS.length];
    const bookingCode = demoBookingCode(bookingSeq);
    const createdAt = new Date(referenceNow.getTime() - (12 - i) * 24 * 60 * 60 * 1000);
    const sentAt = new Date(createdAt.getTime() + 2000);
    logs.push({
      id: demoLogId(seq),
      event_id: demoEventId(seq),
      request_id: `req-demo-ntf-${String(seq).padStart(4, '0')}`,
      notification_type: 'booking_cancelled',
      recipient_email: email,
      subject: `[AURA Cinema] Xác nhận hủy vé — ${bookingCode}`,
      reference_id: demoBookingId(bookingSeq),
      status: 'sent',
      attempt_count: 1,
      provider_message_id: `<demo-msg-${String(seq).padStart(4, '0')}@aura-cinema.local>`,
      error_message: null,
      sent_at: sentAt.toISOString(),
      created_at: createdAt.toISOString(),
      updated_at: sentAt.toISOString(),
    });
  }

  // 5 email_verification emails
  for (let i = 0; i < 5; i += 1) {
    const seq = 26 + i;
    const email = DEMO_RECIPIENTS[i + 5];
    const createdAt = new Date(referenceNow.getTime() - (40 - i) * 24 * 60 * 60 * 1000);
    const sentAt = new Date(createdAt.getTime() + 1800);
    logs.push({
      id: demoLogId(seq),
      event_id: demoEventId(seq),
      request_id: `req-demo-ntf-${String(seq).padStart(4, '0')}`,
      notification_type: 'email_verification',
      recipient_email: email,
      subject: '[AURA Cinema] Xác thực địa chỉ email tài khoản của bạn',
      reference_id: demoUserId(20 + i),
      status: 'sent',
      attempt_count: 1,
      provider_message_id: `<demo-msg-${String(seq).padStart(4, '0')}@aura-cinema.local>`,
      error_message: null,
      sent_at: sentAt.toISOString(),
      created_at: createdAt.toISOString(),
      updated_at: sentAt.toISOString(),
    });
  }

  return logs;
}

/**
 * Seed deterministic notification delivery logs (idempotent).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const logs = buildDemoNotificationLogs();
  await knex('notification_logs').insert(logs).onConflict('event_id').ignore();
}
