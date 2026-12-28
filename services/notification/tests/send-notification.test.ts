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
  logger?: ReturnType<typeof createLogger>;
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
    logger: overrides?.logger ?? createLogger('silent'),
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
    expect(sent.html).toMatch(/180\.000\s₫/);
    expect(sent.text).toMatch(/180\.000\s₫/);
    expect(sent.html).not.toContain('180.000 VND');
    expect(sent.text).not.toContain('180.000 VND');
    expect(sent.text).toContain('QR-TICKET-001');
  });

  it('renders 1, 2, 7, and 8 seats for guest bookings with per-seat QR, full CNM- code, and guest manage link within size limits', async () => {
    for (const seatCount of [1, 2, 7, 8]) {
      const { app, sendMail } = buildTestApp();
      const token = await issueToken();
      const bookingCode = 'CNM-8X4K2P9Q';
      const seats = Array.from({ length: seatCount }, (_, idx) => ({
        seatCode: `A${idx + 1}`,
        seatType: 'standard',
        unitPriceVnd: 90000,
        ticketQrCode: `TKT-0000000000000000000000000000000${idx + 1}`,
      }));

      await request(app)
        .post('/api/v1/notifications/send')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'booking_ticket',
          recipientEmail: 'guest@cinema.local',
          recipientName: 'Khách Vãng Lai',
          bookingCode,
          payload: {
            movieTitle: 'Mưa Đỏ',
            cinemaName: 'AURA Làng Đại Học',
            screenName: 'Phòng 2',
            startsAt: '2026-12-26T12:30:00.000Z',
            totalAmountVnd: seatCount * 90000,
            seats,
            ticketQrCodes: seats.map((s) => s.ticketQrCode),
            guestManageToken: 'gst_v1.sample-token-value',
            guestManageUrl: `https://preview.example/tickets/lookup?code=${bookingCode}&token=gst_v1.sample-token-value`,
            guestManageExpiresAt: '2026-12-27T14:30:00.000Z',
          },
        })
        .expect(200);

      const sent = sendMail.mock.calls[0]?.[0];
      expect(sent.subject).toContain(bookingCode);
      expect(sent.html).toContain(bookingCode);
      expect(sent.text).toContain(bookingCode);

      const imgMatches = sent.html.match(/src="data:image\/png;base64,/g) ?? [];
      expect(imgMatches).toHaveLength(seatCount);

      for (const seat of seats) {
        expect(sent.html).toContain(`Ghế ${seat.seatCode}`);
        expect(sent.html).toContain(seat.ticketQrCode);
        expect(sent.text).toContain(`Ghế ${seat.seatCode}: ${seat.ticketQrCode}`);
      }

      expect(sent.html).toContain(
        `https://preview.example/tickets/lookup?code=${bookingCode}&amp;token=gst_v1.sample-token-value`,
      );
      expect(sent.text).toContain(
        `https://preview.example/tickets/lookup?code=${bookingCode}&token=gst_v1.sample-token-value`,
      );
      expect(Buffer.byteLength(sent.html, 'utf8')).toBeLessThanOrEqual(64 * 1024);
      expect(Buffer.byteLength(sent.text, 'utf8')).toBeLessThanOrEqual(64 * 1024);
    }
  });

  it('formats 19:30 Vietnam showtime accurately even when server TZ is UTC', async () => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const { app, sendMail } = buildTestApp();
      const token = await issueToken();

      await request(app)
        .post('/api/v1/notifications/send')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'booking_ticket',
          recipientEmail: 'guest@cinema.local',
          recipientName: 'Khách UTC',
          bookingCode: 'CNM-TIME1930',
          payload: {
            movieTitle: 'Suất Tối',
            startsAt: '2026-12-26T12:30:00.000Z',
            seats: [{ seatCode: 'B1', ticketQrCode: 'TKT-11112222333344445555666677778888' }],
            ticketQrCodes: ['TKT-11112222333344445555666677778888'],
          },
        })
        .expect(200);

      const sent = sendMail.mock.calls[0]?.[0];
      expect(sent.html).toContain('19:30 26/12/2026');
      expect(sent.text).toContain('19:30 26/12/2026');
    } finally {
      process.env.TZ = previousTz;
    }
  });

  it('omits guest management link and token from member booking emails', async () => {
    const { app, sendMail } = buildTestApp();
    const token = await issueToken();

    await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_ticket',
        recipientEmail: 'member@cinema.local',
        recipientName: 'Thành Viên',
        bookingCode: 'CNM-MEMB0001',
        payload: {
          isGuest: false,
          movieTitle: 'Phim Thành Viên',
          startsAt: '2026-12-26T12:30:00.000Z',
          seats: [{ seatCode: 'C1', ticketQrCode: 'TKT-AAAABBBBCCCCDDDDEEEEFFFF00001111' }],
          ticketQrCodes: ['TKT-AAAABBBBCCCCDDDDEEEEFFFF00001111'],
          guestManageUrl: 'https://preview.example/tickets/lookup?code=CNM-MEMB0001&token=leak',
        },
      })
      .expect(200);

    const sent = sendMail.mock.calls[0]?.[0];
    expect(sent.html).not.toContain('tickets/lookup');
    expect(sent.html).not.toContain('Quản lý đơn đặt vé');
    expect(sent.text).not.toContain('tickets/lookup');
    expect(sent.text).not.toContain('gst_');
  });

  it('rejects guestManageUrl scoped to a different bookingCode with 400 VALIDATION_ERROR', async () => {
    const { app, sendMail } = buildTestApp();
    const token = await issueToken();

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_ticket',
        recipientEmail: 'guest@cinema.local',
        recipientName: 'Guest',
        bookingCode: 'CNM-BOOKING1',
        payload: {
          movieTitle: 'Test',
          seats: [{ seatCode: 'A1', ticketQrCode: 'TKT-11112222333344445555666677778888' }],
          guestManageUrl: 'https://preview.example/tickets/lookup?code=CNM-OTHER999&token=gst_v1.x',
        },
      })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('rejects invalid QR payloads and oversized email bodies instead of silently dropping tickets', async () => {
    const { app, sendMail } = buildTestApp();
    const token = await issueToken();

    const invalidQrRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_ticket',
        recipientEmail: 'guest@cinema.local',
        recipientName: 'Guest',
        bookingCode: 'CNM-BADQR001',
        payload: {
          movieTitle: 'Test',
          seats: [{ seatCode: 'A1', ticketQrCode: 'X'.repeat(1025) }],
        },
      })
      .expect(400);

    expect(invalidQrRes.body.error.code).toBe('VALIDATION_ERROR');

    const tooManySeats = Array.from({ length: 45 }, (_, idx) => ({
      seatCode: `S${idx + 1}`,
      ticketQrCode: `TKT-000000000000000000000000000000${String(idx + 1).padStart(2, '0')}`,
    }));
    const oversizedRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_ticket',
        recipientEmail: 'guest@cinema.local',
        recipientName: 'Guest',
        bookingCode: 'CNM-OVERSIZE',
        payload: {
          movieTitle: 'Oversized Booking',
          seats: tooManySeats,
        },
      })
      .expect(400);

    expect(oversizedRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('formats Vietnam time and escapes HTML in booking_cancelled regression case', async () => {
    const { app, sendMail } = buildTestApp();
    const token = await issueToken();

    await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_cancelled',
        recipientEmail: 'guest@cinema.local',
        recipientName: '<b>Guest</b>',
        bookingCode: 'CNM-CANCEL01',
        payload: {
          movieTitle: 'Phim Hủy',
          startsAt: '2026-12-26T12:30:00.000Z',
          seats: ['D1', 'D2'],
          totalAmountVnd: 180000,
          cancellationReason: '<img src=x onerror=alert(1)>',
        },
      })
      .expect(200);

    const sent = sendMail.mock.calls[0]?.[0];
    expect(sent.html).toContain('19:30 26/12/2026');
    expect(sent.html).toMatch(/180\.000\s₫/);
    expect(sent.text).toMatch(/180\.000\s₫/);
    expect(sent.html).not.toContain('180.000 VND');
    expect(sent.html).toContain('&lt;b&gt;Guest&lt;/b&gt;');
    expect(sent.html).not.toContain('<img src=x');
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

  it('returns 413 PAYLOAD_TOO_LARGE without error logs or stack trace when JSON body exceeds 64kb', async () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => lines.push(line) });
    const { app, sendMail } = buildTestApp({ logger });
    const token = await issueToken();

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'email_verification',
        recipientEmail: 'user@cinema.local',
        recipientName: 'Nguyen Van A',
        payload: {
          verificationUrl: 'http://localhost:5174/verify-email?token=abc',
          note: 'x'.repeat(70 * 1024),
        },
      })
      .expect(413);

    expect(res.body).toEqual({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body exceeds maximum allowed size',
      },
    });
    expect(JSON.stringify(res.body)).not.toContain('Error:');
    expect(sendMail).not.toHaveBeenCalled();
    const logEntries = lines
      .join('')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { level?: number });
    expect(logEntries.some((entry) => (entry.level ?? 0) >= 50)).toBe(false);
  });

  it('returns 400 VALIDATION_ERROR without error logs when JSON body is malformed', async () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (line) => lines.push(line) });
    const { app, sendMail } = buildTestApp({ logger });
    const token = await issueToken();

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send('{"type":')
      .expect(400);

    expect(res.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Malformed request body',
      },
    });
    expect(sendMail).not.toHaveBeenCalled();
    const logEntries = lines
      .join('')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { level?: number });
    expect(logEntries.some((entry) => (entry.level ?? 0) >= 50)).toBe(false);
  });

  it('rejects oversized rendered email bodies with 400 VALIDATION_ERROR across non-ticket templates', async () => {
    const { app, sendMail } = buildTestApp();
    const token = await issueToken();

    const cancelledRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'booking_cancelled',
        recipientEmail: 'guest@cinema.local',
        recipientName: 'Guest',
        bookingCode: 'CNM-BIGCAN01',
        payload: {
          movieTitle: 'Phim Hủy',
          cancellationReason: '<'.repeat(17_000),
        },
      })
      .expect(400);
    expect(cancelledRes.body.error.code).toBe('VALIDATION_ERROR');

    const longUrl = `https://example.com/action?token=${'a'.repeat(35_000)}`;
    const verifyRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'email_verification',
        recipientEmail: 'user@cinema.local',
        recipientName: 'User',
        payload: { verificationUrl: longUrl },
      })
      .expect(400);
    expect(verifyRes.body.error.code).toBe('VALIDATION_ERROR');

    const resetRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'password_reset',
        recipientEmail: 'user@cinema.local',
        recipientName: 'User',
        payload: { resetUrl: longUrl },
      })
      .expect(400);
    expect(resetRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(sendMail).not.toHaveBeenCalled();
  });
});
