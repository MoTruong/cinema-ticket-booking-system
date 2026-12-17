import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './api-client';
import { bookingApi } from './booking-api';

describe('booking-api', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('appends cinemaId to getConcessions when provided', async () => {
    const spy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: [] });
    await bookingApi.getConcessions('cinema-uuid-1');
    expect(spy).toHaveBeenCalledWith('/concessions?cinemaId=cinema-uuid-1', { skipAuth: true });
  });

  it('preserves guestManageToken and paymentCheckoutToken from createBooking', async () => {
    vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      booking: { bookingCode: 'CNM-999999', status: 'pending_payment', totalAmountVnd: 190000 },
      paymentUrl: 'http://localhost:3001/payments/sessions/p1/checkout',
      paymentCheckoutToken: 'chk_1234567890abcdef',
      guestManageToken: 'gst_1234567890abcdef',
    });

    const result = await bookingApi.createBooking({
      showtimeId: 's1',
      holdToken: 'hold-1',
      customerName: 'Guest User',
      customerEmail: 'guest@example.com',
      customerPhone: '0901234567',
      paymentProvider: 'mock_gateway',
    });

    expect(result).toEqual({
      bookingCode: 'CNM-999999',
      status: 'pending_payment',
      totalAmountVnd: 190000,
      paymentUrl: 'http://localhost:3001/payments/sessions/p1/checkout',
      paymentCheckoutToken: 'chk_1234567890abcdef',
      guestManageToken: 'gst_1234567890abcdef',
    });
  });

  it('rewrites internal docker payment hostname and parses checkout JSON response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        paymentId: 'p1',
        bookingCode: 'CNM-999999',
        status: 'SUCCESS',
        webhookDelivered: true,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost:5174', hostname: 'localhost' },
    });

    const res = await bookingApi.completePaymentCheckout(
      'http://payment:3001/payments/sessions/p1/checkout',
      'chk_token',
      'SUCCESS',
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3001/payments/sessions/p1/checkout',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ outcome: 'SUCCESS' }),
      }),
    );
    expect(res).toEqual({
      paymentId: 'p1',
      bookingCode: 'CNM-999999',
      status: 'SUCCESS',
      webhookDelivered: true,
    });
  });

  it('throws when payment checkout returns non-OK HTTP status', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 409 });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost:5174', hostname: 'localhost' },
    });

    await expect(
      bookingApi.completePaymentCheckout(
        'http://localhost:3001/payments/sessions/p1/checkout',
        'chk_token',
      ),
    ).rejects.toThrow('Payment checkout failed (409)');
  });
});
