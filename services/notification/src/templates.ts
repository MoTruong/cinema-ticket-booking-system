import { z } from 'zod';
import { generateQrCode } from './qr.js';

export const NOTIFICATION_TYPES = [
  'email_verification',
  'password_reset',
  'booking_ticket',
  'booking_cancelled',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const sendNotificationBodySchema = z
  .object({
    type: z.enum(NOTIFICATION_TYPES),
    recipientEmail: z.email().max(255),
    recipientName: z.string().trim().min(1).max(150),
    bookingCode: z.string().trim().min(1).max(32).optional(),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();

export type SendNotificationBody = z.infer<typeof sendNotificationBodySchema>;

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const MAX_HTML_BYTES = 64 * 1024;
const MAX_TEXT_BYTES = 64 * 1024;
const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const ISO_DATETIME_WITH_TIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export class NotificationTemplateError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = 'VALIDATION_ERROR') {
    super(message);
    this.name = 'NotificationTemplateError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeSubject(value: string): string {
  return value
    .replace(/\p{Cc}+/gu, ' ')
    .trim()
    .slice(0, 200);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asPositiveNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function sanitizeSafeUrl(value: unknown): string | null {
  const raw = asNonEmptyString(value);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
});

function formatVnd(amount: unknown): string {
  const numeric = asPositiveNumber(amount);
  if (numeric === null) return '';
  return vndFormatter.format(Math.round(numeric));
}

/**
 * Format an ISO-8601 timestamp into Vietnam local time (Asia/Ho_Chi_Minh, HH:mm DD/MM/YYYY)
 * without depending on the host/container timezone.
 */
export function formatVietnamDateTime(value: unknown): string {
  const raw = asNonEmptyString(value);
  if (!raw) return '';
  if (!ISO_DATETIME_WITH_TIME_REGEX.test(raw)) {
    return raw;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw;
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: VIETNAM_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(parsed);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${hour}:${get('minute')} ${get('day')}/${get('month')}/${get('year')}`;
}

interface SeatTicketEntry {
  seatCode: string | null;
  ticketQrCode: string | null;
}

function extractSeatCodes(rawSeats: unknown): string[] {
  if (!Array.isArray(rawSeats)) return [];
  const codes: string[] = [];
  for (const item of rawSeats) {
    if (typeof item === 'string' && item.trim().length > 0) {
      codes.push(item.trim());
    } else if (
      item !== null &&
      typeof item === 'object' &&
      'seatCode' in item &&
      typeof item.seatCode === 'string' &&
      item.seatCode.trim().length > 0
    ) {
      codes.push(item.seatCode.trim());
    }
  }
  return codes;
}

function extractQrCodes(payload: Record<string, unknown>): string[] {
  const raw = payload.ticketQrCodes;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
    .map((entry) => entry.trim());
}

function extractSeatTicketEntries(payload: Record<string, unknown>): SeatTicketEntry[] {
  const rawSeats = Array.isArray(payload.seats) ? payload.seats : [];
  const fallbackQrs = extractQrCodes(payload);

  if (rawSeats.length === 0) {
    return fallbackQrs.map((qr) => ({ seatCode: null, ticketQrCode: qr }));
  }

  const entries: SeatTicketEntry[] = [];
  rawSeats.forEach((item, index) => {
    const fallbackQr = fallbackQrs[index] ?? null;
    if (typeof item === 'string') {
      const seatCode = item.trim();
      if (seatCode.length > 0) {
        entries.push({ seatCode, ticketQrCode: fallbackQr });
      }
      return;
    }
    if (item !== null && typeof item === 'object') {
      const seatCode =
        'seatCode' in item && typeof item.seatCode === 'string' && item.seatCode.trim().length > 0
          ? item.seatCode.trim()
          : null;
      const ticketQrCode =
        'ticketQrCode' in item &&
        typeof item.ticketQrCode === 'string' &&
        item.ticketQrCode.trim().length > 0
          ? item.ticketQrCode.trim()
          : fallbackQr;
      if (seatCode || ticketQrCode) {
        entries.push({ seatCode, ticketQrCode });
      }
    }
  });

  return entries;
}

function extractSafeGuestManageUrl(
  payload: Record<string, unknown>,
  bookingCode: string | undefined,
): string | null {
  if (payload.isGuest === false) {
    return null;
  }
  const safeUrl = sanitizeSafeUrl(payload.guestManageUrl);
  if (!safeUrl) {
    return null;
  }
  if (bookingCode) {
    const parsed = new URL(safeUrl);
    const urlCode = parsed.searchParams.get('code')?.trim();
    if (urlCode && urlCode.toUpperCase() !== bookingCode.trim().toUpperCase()) {
      throw new NotificationTemplateError(
        'Guest management link does not match bookingCode',
        400,
        'VALIDATION_ERROR',
      );
    }
  }
  return safeUrl;
}

function assertWithinEmailSizeLimits(text: string, html: string): void {
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
    throw new NotificationTemplateError(
      'Notification text body exceeds maximum allowed size',
      400,
      'VALIDATION_ERROR',
    );
  }
  if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new NotificationTemplateError(
      'Notification HTML body exceeds maximum allowed size',
      400,
      'VALIDATION_ERROR',
    );
  }
}

function wrapHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="font-family:sans-serif;color:#111827;background:#f9fafb;padding:24px;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;padding:24px;">
    <h1 style="font-size:20px;margin:0 0 16px;color:#4f46e5;">Aura Cinema</h1>
    ${bodyHtml}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px;" />
    <p style="font-size:12px;color:#6b7280;margin:0;">Email tự động từ hệ thống đặt vé Aura Cinema.</p>
  </div>
</body>
</html>`;
}

export async function renderNotificationEmail(input: SendNotificationBody): Promise<RenderedEmail> {
  const safeName = escapeHtml(input.recipientName);
  const { payload } = input;
  let rendered: RenderedEmail;

  switch (input.type) {
    case 'email_verification': {
      const subject = sanitizeSubject('Xác thực tài khoản Aura Cinema');
      const verificationUrl = sanitizeSafeUrl(payload.verificationUrl);
      const expiresInHours = asPositiveNumber(payload.expiresInHours);
      const expiryNote = expiresInHours ? `Liên kết có hiệu lực trong ${expiresInHours} giờ.` : '';

      const textLines = [
        `Xin chào ${input.recipientName},`,
        '',
        'Cảm ơn bạn đã đăng ký tài khoản tại Aura Cinema.',
        verificationUrl
          ? `Vui lòng xác thực email tại đường dẫn sau: ${verificationUrl}`
          : 'Vui lòng mở ứng dụng Aura Cinema để hoàn tất xác thực email.',
        expiryNote,
      ].filter(Boolean);

      const actionHtml = verificationUrl
        ? `<p style="margin:16px 0;"><a href="${escapeHtml(verificationUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Xác thực email</a></p>
           <p style="font-size:12px;color:#4b5563;word-break:break-all;">Hoặc sao chép liên kết: ${escapeHtml(verificationUrl)}</p>`
        : '<p>Vui lòng mở ứng dụng Aura Cinema để hoàn tất xác thực email.</p>';

      const html = wrapHtml(
        subject,
        `<p>Xin chào <strong>${safeName}</strong>,</p>
         <p>Cảm ơn bạn đã đăng ký tài khoản tại Aura Cinema.</p>
         ${actionHtml}
         ${expiryNote ? `<p style="font-size:13px;color:#4b5563;">${escapeHtml(expiryNote)}</p>` : ''}`,
      );

      rendered = { subject, text: textLines.join('\n'), html };
      break;
    }

    case 'password_reset': {
      const subject = sanitizeSubject('Đặt lại mật khẩu Aura Cinema');
      const resetUrl = sanitizeSafeUrl(payload.resetUrl);
      const expiresInMinutes = asPositiveNumber(payload.expiresInMinutes);
      const expiryNote = expiresInMinutes
        ? `Liên kết đặt lại mật khẩu có hiệu lực trong ${expiresInMinutes} phút.`
        : '';

      const textLines = [
        `Xin chào ${input.recipientName},`,
        '',
        'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Aura Cinema của bạn.',
        resetUrl
          ? `Truy cập đường dẫn sau để đặt lại mật khẩu: ${resetUrl}`
          : 'Vui lòng mở ứng dụng Aura Cinema để đặt lại mật khẩu.',
        expiryNote,
      ].filter(Boolean);

      const actionHtml = resetUrl
        ? `<p style="margin:16px 0;"><a href="${escapeHtml(resetUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Đặt lại mật khẩu</a></p>
           <p style="font-size:12px;color:#4b5563;word-break:break-all;">Hoặc sao chép liên kết: ${escapeHtml(resetUrl)}</p>`
        : '<p>Vui lòng mở ứng dụng Aura Cinema để đặt lại mật khẩu.</p>';

      const html = wrapHtml(
        subject,
        `<p>Xin chào <strong>${safeName}</strong>,</p>
         <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Aura Cinema của bạn.</p>
         ${actionHtml}
         ${expiryNote ? `<p style="font-size:13px;color:#4b5563;">${escapeHtml(expiryNote)}</p>` : ''}`,
      );

      rendered = { subject, text: textLines.join('\n'), html };
      break;
    }

    case 'booking_ticket': {
      const codeSuffix = input.bookingCode ? ` - ${input.bookingCode}` : '';
      const subject = sanitizeSubject(`Vé xem phim Aura Cinema${codeSuffix}`);
      const movieTitle = asNonEmptyString(payload.movieTitle) ?? 'Suất chiếu Aura Cinema';
      const cinemaName = asNonEmptyString(payload.cinemaName) ?? '';
      const screenName = asNonEmptyString(payload.screenName) ?? '';
      const startsAt = formatVietnamDateTime(payload.startsAt);
      const totalLabel = formatVnd(payload.totalAmountVnd);
      const ticketEntries = extractSeatTicketEntries(payload);
      const seatCodes = ticketEntries
        .map((entry) => entry.seatCode)
        .filter((code): code is string => code !== null);
      const guestManageUrl = extractSafeGuestManageUrl(payload, input.bookingCode);
      const guestManageExpiresAt = guestManageUrl
        ? formatVietnamDateTime(payload.guestManageExpiresAt)
        : '';

      const ticketTextLines = ticketEntries
        .filter((entry) => entry.ticketQrCode !== null)
        .map((entry) =>
          entry.seatCode
            ? `- Ghế ${entry.seatCode}: ${entry.ticketQrCode}`
            : `- Mã vé QR: ${entry.ticketQrCode}`,
        );

      const textLines = [
        `Xin chào ${input.recipientName},`,
        '',
        'Đặt vé của bạn đã được xác nhận!',
        input.bookingCode ? `Mã đặt vé: ${input.bookingCode}` : '',
        `Phim: ${movieTitle}`,
        cinemaName ? `Rạp: ${cinemaName}` : '',
        screenName ? `Phòng chiếu: ${screenName}` : '',
        startsAt ? `Suất chiếu: ${startsAt}` : '',
        seatCodes.length > 0 ? `Ghế: ${seatCodes.join(', ')}` : '',
        totalLabel ? `Tổng thanh toán: ${totalLabel}` : '',
        ticketTextLines.length > 0 ? 'Danh sách vé & mã QR check-in:' : '',
        ...ticketTextLines,
        guestManageUrl
          ? `Quản lý đơn đặt vé (chỉ áp dụng cho đơn ${input.bookingCode ?? 'này'}): ${guestManageUrl}`
          : '',
        guestManageExpiresAt ? `Liên kết quản lý có hiệu lực đến: ${guestManageExpiresAt}` : '',
      ].filter(Boolean);

      const detailItems: string[] = [];
      if (input.bookingCode) {
        detailItems.push(`<li><strong>Mã đặt vé:</strong> ${escapeHtml(input.bookingCode)}</li>`);
      }
      detailItems.push(`<li><strong>Phim:</strong> ${escapeHtml(movieTitle)}</li>`);
      if (cinemaName) detailItems.push(`<li><strong>Rạp:</strong> ${escapeHtml(cinemaName)}</li>`);
      if (screenName) {
        detailItems.push(`<li><strong>Phòng chiếu:</strong> ${escapeHtml(screenName)}</li>`);
      }
      if (startsAt) {
        detailItems.push(`<li><strong>Suất chiếu:</strong> ${escapeHtml(startsAt)}</li>`);
      }
      if (seatCodes.length > 0) {
        detailItems.push(`<li><strong>Ghế:</strong> ${escapeHtml(seatCodes.join(', '))}</li>`);
      }
      if (totalLabel) {
        detailItems.push(`<li><strong>Tổng thanh toán:</strong> ${escapeHtml(totalLabel)}</li>`);
      }

      const qrBlocks: string[] = [];
      for (const entry of ticketEntries) {
        if (!entry.ticketQrCode) {
          continue;
        }
        let png: Buffer;
        try {
          png = await generateQrCode(entry.ticketQrCode);
        } catch {
          throw new NotificationTemplateError('Invalid ticket QR payload', 400, 'VALIDATION_ERROR');
        }
        const seatLabel = entry.seatCode ? `Ghế ${entry.seatCode}` : 'Vé xem phim';
        const altLabel = entry.seatCode
          ? `QR ${seatLabel} - ${entry.ticketQrCode}`
          : `QR ${entry.ticketQrCode}`;
        qrBlocks.push(
          `<div style="display:inline-block;margin:8px;padding:10px;border:1px solid #e5e7eb;border-radius:8px;text-align:center;vertical-align:top;">
              <div style="font-size:13px;font-weight:600;color:#111827;margin-bottom:6px;">${escapeHtml(seatLabel)}</div>
              <img src="data:image/png;base64,${png.toString('base64')}" alt="${escapeHtml(altLabel)}" width="140" height="140" />
              <div style="font-size:11px;font-family:monospace;color:#374151;margin-top:6px;">${escapeHtml(entry.ticketQrCode)}</div>
            </div>`,
        );
      }

      const guestManageHtml = guestManageUrl
        ? `<div style="margin-top:16px;padding:12px 16px;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:8px;">
            <p style="margin:0 0 8px;font-weight:600;color:#4338ca;">Quản lý đơn đặt vé dành cho khách</p>
            <p style="margin:0 0 10px;font-size:13px;color:#374151;">Sử dụng liên kết riêng dưới đây để xem lại vé hoặc hủy đơn đặt vé${input.bookingCode ? ` <strong>${escapeHtml(input.bookingCode)}</strong>` : ''} theo chính sách của rạp:</p>
            <p style="margin:0 0 8px;"><a href="${escapeHtml(guestManageUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:8px 14px;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;">Quản lý đơn đặt vé</a></p>
            <p style="margin:0;font-size:12px;color:#4b5563;word-break:break-all;">Hoặc sao chép liên kết: ${escapeHtml(guestManageUrl)}</p>
            ${guestManageExpiresAt ? `<p style="margin:6px 0 0;font-size:12px;color:#6b7280;">Liên kết có hiệu lực đến: ${escapeHtml(guestManageExpiresAt)}</p>` : ''}
          </div>`
        : '';

      const baseBody = `<p>Xin chào <strong>${safeName}</strong>,</p>
         <p>Đặt vé của bạn đã được xác nhận thành công.</p>
         <ul style="padding-left:20px;line-height:1.6;">${detailItems.join('')}</ul>`;

      const html = wrapHtml(
        subject,
        `${baseBody}${qrBlocks.length > 0 ? `<div style="margin-top:16px;">${qrBlocks.join('')}</div>` : ''}${guestManageHtml}`,
      );
      const text = textLines.join('\n');

      rendered = { subject, text, html };
      break;
    }

    case 'booking_cancelled': {
      const codeSuffix = input.bookingCode ? ` - ${input.bookingCode}` : '';
      const subject = sanitizeSubject(`Xác nhận hủy vé Aura Cinema${codeSuffix}`);
      const movieTitle = asNonEmptyString(payload.movieTitle) ?? 'Suất chiếu Aura Cinema';
      const cinemaName = asNonEmptyString(payload.cinemaName) ?? '';
      const screenName = asNonEmptyString(payload.screenName) ?? '';
      const startsAt = formatVietnamDateTime(payload.startsAt);
      const totalLabel = formatVnd(payload.totalAmountVnd);
      const reason = asNonEmptyString(payload.cancellationReason) ?? '';
      const seatCodes = extractSeatCodes(payload.seats);

      const textLines = [
        `Xin chào ${input.recipientName},`,
        '',
        'Đơn đặt vé của bạn tại Aura Cinema đã được hủy.',
        input.bookingCode ? `Mã đặt vé: ${input.bookingCode}` : '',
        `Phim: ${movieTitle}`,
        cinemaName ? `Rạp: ${cinemaName}` : '',
        screenName ? `Phòng chiếu: ${screenName}` : '',
        startsAt ? `Suất chiếu: ${startsAt}` : '',
        seatCodes.length > 0 ? `Ghế đã trả: ${seatCodes.join(', ')}` : '',
        totalLabel ? `Giá trị đơn: ${totalLabel}` : '',
        reason ? `Lý do: ${reason}` : '',
      ].filter(Boolean);

      const detailItems: string[] = [];
      if (input.bookingCode) {
        detailItems.push(`<li><strong>Mã đặt vé:</strong> ${escapeHtml(input.bookingCode)}</li>`);
      }
      detailItems.push(`<li><strong>Phim:</strong> ${escapeHtml(movieTitle)}</li>`);
      if (cinemaName) detailItems.push(`<li><strong>Rạp:</strong> ${escapeHtml(cinemaName)}</li>`);
      if (screenName) {
        detailItems.push(`<li><strong>Phòng chiếu:</strong> ${escapeHtml(screenName)}</li>`);
      }
      if (startsAt) {
        detailItems.push(`<li><strong>Suất chiếu:</strong> ${escapeHtml(startsAt)}</li>`);
      }
      if (seatCodes.length > 0) {
        detailItems.push(
          `<li><strong>Ghế đã trả:</strong> ${escapeHtml(seatCodes.join(', '))}</li>`,
        );
      }
      if (totalLabel) {
        detailItems.push(`<li><strong>Giá trị đơn:</strong> ${escapeHtml(totalLabel)}</li>`);
      }
      if (reason) detailItems.push(`<li><strong>Lý do:</strong> ${escapeHtml(reason)}</li>`);

      const html = wrapHtml(
        subject,
        `<p>Xin chào <strong>${safeName}</strong>,</p>
         <p>Đơn đặt vé của bạn tại Aura Cinema đã được hủy thành công.</p>
         <ul style="padding-left:20px;line-height:1.6;">${detailItems.join('')}</ul>`,
      );

      rendered = { subject, text: textLines.join('\n'), html };
      break;
    }
  }

  assertWithinEmailSizeLimits(rendered.text, rendered.html);
  return rendered;
}
