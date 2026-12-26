import { expect, type Page } from '@playwright/test';
import type { MailpitMessage } from '../helpers/mailpit.js';

export interface BookSeatsAsCustomerOptions {
  cinemaId: string;
  showtimeId: string;
  startDate: string;
  seatCodes: string[];
  comboName?: string;
  expectedCustomer?: {
    fullName?: string;
    email?: string;
    phone?: string;
  };
}

export interface IssuedTicket {
  seatCode: string;
  ticketQrCode: string;
}

export interface CompletedBookingResult {
  bookingCode: string;
  tickets: IssuedTicket[];
}

const TICKET_QR_PATTERN = /^TKT-[A-F0-9]{32}$/;
const TICKET_QR_GLOBAL_PATTERN = /TKT-[A-F0-9]{32}/g;

/**
 * Reusable L3 customer booking helper: selects showtime, seats, optional combo,
 * completes mock QR checkout, and extracts each seat's unique ticket QR code from the result page.
 */
export async function bookSeatsAsCustomer(
  page: Page,
  options: BookSeatsAsCustomerOptions,
): Promise<CompletedBookingResult> {
  if (options.seatCodes.length === 0) {
    throw new Error('bookSeatsAsCustomer requires at least one seat code');
  }

  const showtimesUrl = `/showtimes?cinemaId=${encodeURIComponent(options.cinemaId)}&date=${encodeURIComponent(options.startDate)}`;
  await page.goto(showtimesUrl);

  const showtimeLink = page.locator(`a[href="/booking/${options.showtimeId}/seats"]`);
  await expect(showtimeLink).toBeVisible();
  await showtimeLink.click();

  await expect(page).toHaveURL(new RegExp(`/booking/${options.showtimeId}/seats$`));
  await expect(page.locator(`[data-seat-id="${options.seatCodes[0]}"]`)).toBeVisible();

  for (const seatCode of options.seatCodes) {
    const seatButton = page.locator(`[data-seat-id="${seatCode}"]`);
    await seatButton.click();
    await expect(seatButton).toHaveAttribute('aria-pressed', 'true');
  }

  await page.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
  await expect(page).toHaveURL(/\/booking\/[^/]+\/combos$/);

  if (options.comboName) {
    const addComboButton = page.getByRole('button', { name: `Thêm 1 ${options.comboName}` });
    await expect(addComboButton).toBeVisible();
    await addComboButton.click();
    await page.getByRole('button', { name: /Xác nhận thông tin/ }).click();
  } else {
    await page.getByRole('button', { name: 'Bỏ qua chọn bắp nước' }).click();
  }

  await expect(page).toHaveURL(/\/booking\/[^/]+\/checkout$/);

  if (options.expectedCustomer?.fullName !== undefined) {
    await expect(page.getByLabel(/^Họ và tên/)).toHaveValue(options.expectedCustomer.fullName);
  }
  if (options.expectedCustomer?.phone !== undefined) {
    await expect(page.getByLabel(/^Số điện thoại/)).toHaveValue(options.expectedCustomer.phone);
  }
  if (options.expectedCustomer?.email !== undefined) {
    await expect(page.getByLabel(/^Email/)).toHaveValue(options.expectedCustomer.email);
  }

  await page.getByRole('checkbox', { name: /Điều khoản đặt vé/i }).check();
  await page.getByRole('button', { name: /Tiếp tục thanh toán/ }).click();
  await expect(page).toHaveURL(/\/booking\/[^/]+\/payment$/);

  await page.getByRole('button', { name: /Tiếp tục với mã QR/ }).click();
  await expect(page).toHaveURL(/\/bookings\/result\/(CNM-[A-Z0-9]+)$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Thanh toán thành công' })).toBeVisible();

  const urlMatch = page.url().match(/\/bookings\/result\/(CNM-[A-Z0-9]+)/);
  if (!urlMatch?.[1]) {
    throw new Error(`Could not extract bookingCode from result URL: ${page.url()}`);
  }
  const bookingCode = urlMatch[1];

  const seatSwitcher = page.getByRole('group', { name: 'Chọn ghế để xem vé' });
  await expect(seatSwitcher).toBeVisible();

  const tickets: IssuedTicket[] = [];
  const seenQrCodes = new Set<string>();

  for (const seatCode of options.seatCodes) {
    await seatSwitcher.getByRole('button', { name: seatCode, exact: true }).click();
    const qrSpan = page
      .locator('p', { hasText: /^Mã vé$/ })
      .locator('..')
      .locator('span', { hasText: TICKET_QR_PATTERN })
      .first();
    await expect(qrSpan).toBeVisible();

    const ticketQrCode = (await qrSpan.innerText()).trim();
    expect(ticketQrCode).toMatch(TICKET_QR_PATTERN);
    expect(seenQrCodes.has(ticketQrCode)).toBe(false);
    seenQrCodes.add(ticketQrCode);

    tickets.push({ seatCode, ticketQrCode });
  }

  return { bookingCode, tickets };
}

/**
 * Extract deduplicated `TKT-<32 hex>` ticket QR payloads from a Mailpit message body.
 */
export function extractTicketQrCodesFromEmail(message: MailpitMessage): string[] {
  const found = new Set<string>();
  for (const body of [message.Text ?? '', message.HTML ?? '']) {
    const matches = body.match(TICKET_QR_GLOBAL_PATTERN);
    if (matches) {
      for (const code of matches) {
        found.add(code);
      }
    }
  }
  return [...found];
}
