import QRCode from 'qrcode';
import { z } from 'zod';

const payloadSchema = z
  .string()
  .refine((value) => value.trim().length > 0 && Buffer.byteLength(value) <= 1024);

export async function generateQrCode(payload: string): Promise<Buffer> {
  if (!payloadSchema.safeParse(payload).success) throw new Error('Invalid QR payload');
  try {
    return await QRCode.toBuffer(payload, { type: 'png', errorCorrectionLevel: 'M' });
  } catch {
    throw new Error('QR generation failed');
  }
}
