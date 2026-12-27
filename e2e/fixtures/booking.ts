import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { type MailpitMessage, waitForEmail } from '../helpers/mailpit.js';

export interface CustomerAccount {
  email: string;
  password: string;
  fullName: string;
  phone: string;
}

export interface GuestContactData {
  fullName: string;
  phone: string;
  email: string;
}

export interface ShowtimeCandidate {
  id: string;
  movieId: string;
  movieTitle: string;
  cinemaId: string;
  cinemaName: string;
  screenName: string;
  format: string;
  startsAt: string;
  vnDate: string;
}

export interface ApiSeatItem {
  seatId: string;
  rowLabel: string;
  seatNumber: number;
  seatCode: string;
  gridRow: number;
  gridCol: number;
  seatType: 'standard' | 'vip' | 'couple';
  pairGroupCode: string | null;
  status: 'available' | 'held' | 'sold' | 'booked';
  priceVnd?: number;
  unitPriceVnd?: number;
}

export interface ShowtimeSeatDiscovery {
  showtime: ShowtimeCandidate;
  seats: ApiSeatItem[];
  availableStandard: ApiSeatItem[];
  availableVip: ApiSeatItem[];
  availableCouplePairs: Array<{
    pairGroupCode: string;
    seats: ApiSeatItem[];
    totalPriceVnd: number;
  }>;
  orphanCandidate?: {
    anchorSeat: ApiSeatItem;
    orphanSeat: ApiSeatItem;
    skipSeat: ApiSeatItem;
  };
}

export interface BookingEmailDetails {
  bookingCode: string;
  seatQrMap: Map<string, string>;
  guestManageUrl: string | null;
  guestManageToken: string | null;
}

function readEnvValue(key: string): string | undefined {
  if (process.env[key]?.trim()) {
    return process.env[key].trim();
  }
  const candidates = [process.env.E2E_ENV_FILE ?? '.env.e2e', '.env'];
  for (const relPath of candidates) {
    const fullPath = resolve(process.cwd(), relPath);
    if (!existsSync(fullPath)) continue;
    const content = readFileSync(fullPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const k = line.slice(0, eqIdx).trim();
      if (k === key) {
        const val = line.slice(eqIdx + 1).trim();
        if (val) return val;
      }
    }
  }
  return undefined;
}

export function getApiBaseUrl(): string {
  const fromEnv = readEnvValue('VITE_API_BASE_URL');
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  const port = readEnvValue('API_PORT') ?? '3000';
  return `http://localhost:${port}/api/v1`;
}

export function getSeededCustomerAccount(variant: 1 | 2 = 1): CustomerAccount {
  const password = readEnvValue('SEED_DEMO_PASSWORD');
  if (!password) {
    throw new Error('Missing SEED_DEMO_PASSWORD in environment (.env.e2e or .env)');
  }
  if (variant === 2) {
    return {
      email: 'customer2@cinema.local',
      password,
      fullName: 'Nguyễn Thảo Khách Hàng',
      phone: '0901000013',
    };
  }
  return {
    email: 'customer@cinema.local',
    password,
    fullName: 'Lê Minh Khách Hàng',
    phone: '0901000004',
  };
}

export function createGuestContact(): GuestContactData {
  const suffix = randomUUID().slice(0, 8);
  return {
    fullName: `Khách Vãng Lai ${suffix}`,
    phone: `090${Math.floor(1000000 + Math.random() * 8999999)}`,
    email: `guest.e2e.${Date.now()}.${suffix}@cinema.local`,
  };
}

export function formatVnDateIso(isoTimestamp: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(isoTimestamp));
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function formatVnTimeText(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(isoTimestamp));
}

export function formatVnDateText(isoTimestamp: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(isoTimestamp));
}

export function formatVndText(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);
}

function findOrphanCandidate(
  seats: ApiSeatItem[],
): ShowtimeSeatDiscovery['orphanCandidate'] | undefined {
  const byRow = new Map<number, ApiSeatItem[]>();
  for (const s of seats) {
    const row = byRow.get(s.gridRow) ?? [];
    row.push(s);
    byRow.set(s.gridRow, row);
  }
  for (const rowSeats of byRow.values()) {
    const sorted = [...rowSeats].sort((a, b) => a.gridCol - b.gridCol);
    for (let i = 0; i <= sorted.length - 3; i++) {
      const s0 = sorted[i]!;
      const s1 = sorted[i + 1]!;
      const s2 = sorted[i + 2]!;
      if (
        s1.gridCol - s0.gridCol === 1 &&
        s2.gridCol - s1.gridCol === 1 &&
        s0.status === 'available' &&
        s1.status === 'available' &&
        s2.status === 'available' &&
        s0.seatType !== 'couple' &&
        s1.seatType !== 'couple' &&
        s2.seatType !== 'couple'
      ) {
        return { anchorSeat: s0, orphanSeat: s1, skipSeat: s2 };
      }
    }
  }
  return undefined;
}

export async function findBookableShowtime(
  options: {
    requireCoupleSeat?: boolean;
    requireVipSeat?: boolean;
    requireOrphanCandidate?: boolean;
    minAvailableStandard?: number;
    excludeShowtimeIds?: string[];
  } = {},
): Promise<ShowtimeSeatDiscovery> {
  const apiBase = getApiBaseUrl();
  const minStartMs = Date.now() + 3 * 60 * 60 * 1000;
  const exclude = new Set(options.excludeShowtimeIds ?? []);

  const showtimesRes = await fetch(`${apiBase}/showtimes?status=on_sale&pageSize=100`);
  if (!showtimesRes.ok) {
    throw new Error(`Failed to fetch showtimes: HTTP ${showtimesRes.status}`);
  }
  const showtimesPayload = (await showtimesRes.json()) as {
    data?: Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
  };
  const showtimesRaw = showtimesPayload.data ?? showtimesPayload.items ?? [];

  for (const raw of showtimesRaw) {
    const id = String(raw.id ?? '');
    if (!id || exclude.has(id)) continue;
    const startsAt = String(raw.startsAt ?? '');
    if (!startsAt || Date.parse(startsAt) < minStartMs) continue;

    const seatsRes = await fetch(`${apiBase}/showtimes/${encodeURIComponent(id)}/seats`);
    if (!seatsRes.ok) continue;
    const seatsJson = (await seatsRes.json()) as {
      seats?: ApiSeatItem[];
      data?: { seats?: ApiSeatItem[] };
    };
    const seats = seatsJson.seats ?? seatsJson.data?.seats ?? [];

    const availableStandard = seats.filter(
      (s) => s.status === 'available' && s.seatType === 'standard',
    );
    const availableVip = seats.filter((s) => s.status === 'available' && s.seatType === 'vip');

    const coupleGroups = new Map<string, ApiSeatItem[]>();
    for (const s of seats) {
      if (s.seatType === 'couple' && s.pairGroupCode) {
        const grp = coupleGroups.get(s.pairGroupCode) ?? [];
        grp.push(s);
        coupleGroups.set(s.pairGroupCode, grp);
      }
    }
    const availableCouplePairs = [...coupleGroups.entries()]
      .filter(([, grp]) => grp.length === 2 && grp.every((s) => s.status === 'available'))
      .map(([pairGroupCode, grp]) => ({
        pairGroupCode,
        seats: grp,
        totalPriceVnd: grp.reduce((sum, s) => sum + Number(s.priceVnd ?? s.unitPriceVnd ?? 0), 0),
      }));

    if (options.requireCoupleSeat && availableCouplePairs.length === 0) continue;
    if (options.requireVipSeat && availableVip.length === 0) continue;
    if (options.minAvailableStandard && availableStandard.length < options.minAvailableStandard) {
      continue;
    }

    const orphanCandidate = findOrphanCandidate(seats);
    if (options.requireOrphanCandidate && !orphanCandidate) continue;

    const movieId = String(raw.movieId ?? '');
    let movieTitle = String(raw.movieTitle ?? '');
    if (!movieTitle && movieId) {
      const mRes = await fetch(`${apiBase}/movies/${encodeURIComponent(movieId)}`);
      if (mRes.ok) {
        const mJson = (await mRes.json()) as { title?: string; data?: { title?: string } };
        movieTitle = mJson.title ?? mJson.data?.title ?? '';
      }
    }

    return {
      showtime: {
        id,
        movieId,
        movieTitle,
        cinemaId: String(raw.cinemaId ?? ''),
        cinemaName: String(raw.cinemaName ?? ''),
        screenName: String(raw.screenName ?? ''),
        format: String(raw.format ?? '2D'),
        startsAt,
        vnDate: formatVnDateIso(startsAt),
      },
      seats,
      availableStandard,
      availableVip,
      availableCouplePairs,
      orphanCandidate,
    };
  }

  throw new Error('No bookable showtime found matching seat criteria.');
}

export async function loginCustomerViaUi(page: Page, account: CustomerAccount): Promise<void> {
  await page.goto('/?auth=login');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible();

  await dialog.getByLabel('Email hoặc số điện thoại').fill(account.email);
  await dialog.getByLabel(/^Mật khẩu(\s*\*)?$/).fill(account.password);
  await dialog.getByRole('button', { name: 'Đăng nhập' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole('link', { name: account.fullName })).toBeVisible();
}

export async function waitForBookingTicketEmail(
  recipientEmail: string,
  bookingCode: string,
): Promise<MailpitMessage> {
  return waitForEmail({
    to: recipientEmail,
    subjectIncludes: bookingCode,
    timeoutMs: 30_000,
  });
}

export function extractBookingEmailDetails(message: MailpitMessage): BookingEmailDetails {
  const text = message.Text ?? '';
  const html = message.HTML ?? '';

  const codeMatch =
    text.match(/Mã đặt vé:\s*(CNM-[A-Z0-9]+)/i) ??
    html.match(/Mã đặt vé:<\/strong>\s*(CNM-[A-Z0-9]+)/i) ??
    message.Subject.match(/(CNM-[A-Z0-9]+)/i);
  if (!codeMatch?.[1]) {
    throw new Error(`Unable to extract bookingCode from email: ${message.Subject}`);
  }
  const bookingCode = codeMatch[1];

  const seatQrMap = new Map<string, string>();
  const seatQrRegex = /-\s*Ghế\s+([A-Z0-9-]+):\s*([^\s\r\n]+)/g;
  for (const match of text.matchAll(seatQrRegex)) {
    if (match[1] && match[2]) {
      seatQrMap.set(match[1], match[2]);
    }
  }

  const manageUrlRegex = /https?:\/\/[^\s"'<>]+?\/tickets\/lookup\?[^\s"'<>]+/i;
  const rawUrlMatch = text.match(manageUrlRegex) ?? html.match(manageUrlRegex);
  const guestManageUrl = rawUrlMatch?.[0]?.replaceAll('&amp;', '&') ?? null;

  let guestManageToken: string | null = null;
  if (guestManageUrl) {
    try {
      const parsed = new URL(guestManageUrl);
      guestManageToken = parsed.searchParams.get('token');
    } catch {
      guestManageToken = null;
    }
  }

  return {
    bookingCode,
    seatQrMap,
    guestManageUrl,
    guestManageToken,
  };
}
