import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateQrCode } from '../src/qr.js';

describe('QR PNG helper', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['ticket-fixture', 'Vé thử 🎟️', 'a'.repeat(1024)])(
    'returns PNG bytes',
    async (payload) => {
      const result = await generateQrCode(payload);
      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    },
  );
  it.each(['', ' \n ', 'a'.repeat(1025), 'é'.repeat(513)])(
    'rejects invalid or oversized payloads',
    async (payload) => {
      await expect(generateQrCode(payload)).rejects.toThrow('Invalid QR payload');
    },
  );
  it('returns a safe error when the library fails', async () => {
    vi.spyOn(QRCode, 'toBuffer').mockImplementationOnce(() => {
      throw new Error('payload-fixture');
    });
    await expect(generateQrCode('payload-fixture')).rejects.toThrow(/^QR generation failed$/);
  });
});
