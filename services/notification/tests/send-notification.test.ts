import { generateKeyPairSync } from 'node:crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, NOTIFICATION_SEND_SCOPE } from '../src/app.js';
import { createLogger } from '../src/logger.js';
import { createServiceTokenVerifier } from '../src/service-auth.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const ISSUER = 'core-api';
const AUDIENCE = 'notification';

async function issueToken(scope = NOTIFICATION_SEND_SCOPE): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ scope })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + 30)
    .sign(privateKey);
}

function buildTestApp(overrides?: {
  sendMail?: ReturnType<typeof vi.fn>;
  logStore?: {
    createPending: ReturnType<typeof vi.fn>;
    markSent: ReturnType<typeof vi.fn>;
    markFailed: ReturnType<typeof vi.fn>;
  };
}) {
  const sendMail = overrides?.sendMail ?? vi.fn().mockResolvedValue({ messageId: '<msg-1@test>' });
  const logStore = overrides?.logStore ?? {
    createPending: vi.fn().mockResolvedValue({ id: '550e8400-e29b-41d4-a716-446655440000' }),
    markSent: vi.fn().mockResolvedValue(undefined),
    markFailed: vi.fn().mockResolvedValue(undefined),
  };
  const app = createApp({
    database: { raw: vi.fn().mockResolvedValue({}) },
    checkSmtp: vi.fn().mockResolvedValue(undefined),
    logger: createLogger('silent'),
    sendMail,
    verifyServiceToken: createServiceTokenVerifier({
      key: publicKey,
      issuer: ISSUER,
      audience: AUDIENCE,
    }),
    logStore,
  });
  return { app, sendMail, logStore };
}

describe('POST /api/v1/notifications/send', () => {
  it('rejects requests without a valid service token (401) or wrong scope (403)', async () => {
    const { app } = buildTestApp();
    await request(app).post('/api/v1/notifications/send').send({}).expect(401);

    const badScopeToken = await issueToken('payment:write');
    await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${badScopeToken}`)
      .send({})
      .expect(403);
  });

  it('rejects invalid payloads with 400 VALIDATION_ERROR', async () => {
    const { app } = buildTestApp();
    const token = await issueToken();
    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'unknown', recipientEmail: 'not-an-email' })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('renders escaped HTML and delivers email_verification notifications', async () => {
    const { app, sendMail, logStore } = buildTestApp();
    const token = await issueToken();

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'email_verification',
        recipientEmail: 'user@cinema.local',
        recipientName: '<script>alert(1)</script>',
        payload: {
          verificationUrl: 'http://localhost:5174/verify-email?token=abc123',
          expiresInHours: 24,
        },
      })
      .expect(200);

    expect(res.body).toEqual({
      notificationId: '550e8400-e29b-41d4-a716-446655440000',
      status: 'sent',
    });
    expect(sendMail).toHaveBeenCalledOnce();
    const sent = sendMail.mock.calls[0]?.[0];
    expect(sent.to).toBe('user@cinema.local');
    expect(sent.html).not.toContain('<script>');
    expect(sent.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(sent.text).toContain('http://localhost:5174/verify-email?token=abc123');
    expect(logStore.markSent).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440000',
      '<msg-1@test>',
    );
  });

  it('renders booking_ticket email with embedded QR code PNGs', async () => {
    const { app, sendMail } = buildTestApp();
    const token = await issueToken();

    await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_ticket',
        recipientEmail: 'customer@cinema.local',
        recipientName: 'Nguyen Van A',
        bookingCode: 'CTBS-20261216-ABCD',
        payload: {
          movieTitle: 'Hành Trình Ngân Hà',
          cinemaName: 'AURA Làng Đại Học',
          screenName: 'Phòng 1',
          startsAt: '2026-12-16T12:00:00.000Z',
          totalAmountVnd: 180000,
          seats: [{ seatCode: 'A1', ticketQrCode: 'QR-TICKET-001' }],
          ticketQrCodes: ['QR-TICKET-001'],
        },
      })
      .expect(200);

    const sent = sendMail.mock.calls[0]?.[0];
    expect(sent.subject).toContain('CTBS-20261216-ABCD');
    expect(sent.html).toContain('data:image/png;base64,');
    expect(sent.text).toContain('QR-TICKET-001');
  });

  it('marks notification log failed and returns 502 if SMTP delivery fails', async () => {
    const { app, logStore } = buildTestApp({
      sendMail: vi.fn().mockRejectedValue(new Error('SMTP delivery failed')),
    });
    const token = await issueToken();

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'password_reset',
        recipientEmail: 'user@cinema.local',
        recipientName: 'Nguyen Van A',
        payload: {
          resetUrl: 'http://localhost:5174/reset-password?token=xyz',
          expiresInMinutes: 30,
        },
      })
      .expect(502);

    expect(res.body.error.code).toBe('NOTIFICATION_DELIVERY_FAILED');
    expect(logStore.markFailed).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440000',
      'SMTP delivery failed',
    );
  });
});
