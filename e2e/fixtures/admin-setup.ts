import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page } from '@playwright/test';

export const ADMIN_DEMO_EMAIL = 'admin@cinema.local';

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
// Mirrors MM-DD entries in services/api/src/db/seeds/04_pricing_holidays_concessions.js
const SEEDED_HOLIDAY_MMDD = new Set(['01-01', '04-30', '05-01', '09-02', '12-25']);

const vnDateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export type AdminSetupDayType = 'weekday' | 'weekend';

export interface AdminSetupPricingRuleSpec {
  name: string;
  seatType: 'standard' | 'vip' | 'couple';
  priceVnd: number;
}

export interface AdminSetupData {
  suffix: string;
  cinemaName: string;
  cinemaSlug: string;
  cinemaStreet: string;
  cinemaWard: string;
  cinemaCity: string;
  cinemaPhone: string;
  screenName: string;
  rowTypes: readonly ['standard', 'vip', 'vip', 'couple'];
  genreName: string;
  genreSlug: string;
  movieTitle: string;
  movieSlug: string;
  durationMinutes: number;
  ageRating: 'T13';
  language: string;
  subtitle: string;
  todayVnDate: string;
  targetDate: string;
  targetDayMonth: string;
  dayType: AdminSetupDayType;
  startTime: string;
  expectedEndTime: string;
  pricingRules: readonly AdminSetupPricingRuleSpec[];
  prices: {
    standard: number;
    vip: number;
    couplePerSeat: number;
    couplePairDisplay: number;
    minPriceVnd: number;
    sampleSelectionTotalVnd: number;
  };
  comboName: string;
  comboPriceVnd: number;
  comboDescription: string;
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const result: Record<string, string> = {};
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const rawValue = line.slice(eqIdx + 1).trim();
    const value =
      (rawValue.startsWith('"') && rawValue.endsWith('"')) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'"))
        ? rawValue.slice(1, -1)
        : rawValue;
    if (key) {
      result[key] = value;
    }
  }
  return result;
}

let cachedEnvFile: Record<string, string> | null = null;

function readEnvFileValues(): Record<string, string> {
  if (cachedEnvFile) return cachedEnvFile;
  const e2eEnvPath = resolve(process.cwd(), process.env.E2E_ENV_FILE ?? '.env.e2e');
  const filePath = existsSync(e2eEnvPath) ? e2eEnvPath : resolve(process.cwd(), '.env');
  cachedEnvFile = parseEnvFile(filePath);
  return cachedEnvFile;
}

function resolveEnvVar(name: string): string | undefined {
  const fromProcess = process.env[name]?.trim();
  if (fromProcess) return fromProcess;
  const fromFile = readEnvFileValues()[name]?.trim();
  return fromFile || undefined;
}

/**
 * Resolve the seeded demo account password from env or `.env.e2e`/`.env` without logging secrets.
 */
export function getDemoPassword(): string {
  const password = resolveEnvVar('E2E_DEMO_PASSWORD') ?? resolveEnvVar('SEED_DEMO_PASSWORD');
  if (!password) {
    throw new Error(
      'Missing demo password for E2E tests. Set E2E_DEMO_PASSWORD or SEED_DEMO_PASSWORD in .env.e2e or environment.',
    );
  }
  return password;
}

/**
 * Format a Date as a Vietnam-local (`Asia/Ho_Chi_Minh`) `YYYY-MM-DD` calendar key.
 */
export function getVnTodayDateKey(now: Date = new Date()): string {
  return vnDateKeyFormatter.format(now);
}

/**
 * Pick a future Vietnam date within `/showtimes`'s 7-day picker (`days +1..+6`)
 * that does not fall on a seeded public holiday, ensuring deterministic weekday/weekend pricing.
 */
export function pickNonHolidayFutureVnDate(now: Date = new Date()): {
  date: string;
  dayMonth: string;
  dayType: AdminSetupDayType;
} {
  const vnToday = getVnTodayDateKey(now);
  const startUtcMidnightMs = Date.parse(`${vnToday}T00:00:00Z`);

  for (let offset = 1; offset <= 6; offset += 1) {
    const candidate = new Date(startUtcMidnightMs + offset * 86_400_000);
    const date = candidate.toISOString().slice(0, 10);
    const mmdd = date.slice(5);
    if (SEEDED_HOLIDAY_MMDD.has(mmdd)) continue;

    const dayOfWeek = candidate.getUTCDay();
    return {
      date,
      dayMonth: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
      dayType: dayOfWeek === 0 || dayOfWeek === 6 ? 'weekend' : 'weekday',
    };
  }

  throw new Error('Could not find a non-holiday Vietnam date within the next 6 days');
}

/**
 * Build a regex matching `Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })`.
 */
export function formatVndRegex(amountVnd: number): RegExp {
  const formattedDigits = new Intl.NumberFormat('vi-VN').format(amountVnd);
  const escaped = formattedDigits.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`${escaped}\\s*₫`);
}

/**
 * Generate collision-free test entities and distinctive non-seed prices for one L1 E2E run.
 */
export function buildAdminSetupData(now: Date = new Date()): AdminSetupData {
  const suffix = randomUUID().slice(0, 8);
  const todayVnDate = getVnTodayDateKey(now);
  const future = pickNonHolidayFutureVnDate(now);

  const standard = 83_000;
  const vip = 113_000;
  const couplePerSeat = 107_000;
  const couplePairDisplay = couplePerSeat * 2;

  return {
    suffix,
    // Leading "00" sorts before seeded "AURA L..." cinemas so it stays on page 1 of GET /cinemas
    cinemaName: `AURA 00 L1 ${suffix}`,
    cinemaSlug: `aura-00-l1-${suffix}`,
    cinemaStreet: '123 Lê Lợi',
    cinemaWard: 'Phường Bến Thành',
    cinemaCity: 'TP. Hồ Chí Minh',
    cinemaPhone: '02838221234',
    screenName: `Phòng L1 ${suffix}`,
    rowTypes: ['standard', 'vip', 'vip', 'couple'],
    genreName: `Thể Loại L1 ${suffix}`,
    genreSlug: `the-loai-l1-${suffix}`,
    movieTitle: `Phim L1 ${suffix}`,
    movieSlug: `phim-l1-${suffix}`,
    durationMinutes: 115,
    ageRating: 'T13',
    language: 'Tiếng Việt',
    subtitle: 'Phụ đề Anh',
    todayVnDate,
    targetDate: future.date,
    targetDayMonth: future.dayMonth,
    dayType: future.dayType,
    startTime: '19:30',
    expectedEndTime: '21:40',
    pricingRules: [
      { name: `2D Thường L1 ${suffix}`, seatType: 'standard', priceVnd: standard },
      { name: `2D VIP L1 ${suffix}`, seatType: 'vip', priceVnd: vip },
      { name: `2D Đôi L1 ${suffix}`, seatType: 'couple', priceVnd: couplePerSeat },
    ],
    prices: {
      standard,
      vip,
      couplePerSeat,
      couplePairDisplay,
      minPriceVnd: standard,
      sampleSelectionTotalVnd: standard + vip + couplePairDisplay,
    },
    comboName: `Combo L1 ${suffix}`,
    comboPriceVnd: 119_000,
    comboDescription: '1 bắp lớn + 2 nước L1',
  };
}

/**
 * Stub only the external Vietnam provinces lookup so `CreateCinemaDialog` stays deterministic offline/CI.
 */
export async function mockVietnamProvincesApi(page: Page): Promise<void> {
  await page.route('https://provinces.open-api.vn/api/v2/**', async (route) => {
    const url = route.request().url();
    if (url.includes('depth=2')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ wards: [{ code: 26743, name: 'Phường Bến Thành' }] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ code: 79, name: 'Thành phố Hồ Chí Minh' }]),
    });
  });
}

/**
 * Sign in as the seeded `admin` account via the login modal and verify redirect to `/admin/dashboard`.
 */
export async function loginAdminViaUi(page: Page, password: string): Promise<void> {
  await page.goto('/?auth=login');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Đăng nhập' })).toBeVisible();

  await dialog.getByLabel('Email hoặc số điện thoại').fill(ADMIN_DEMO_EMAIL);
  await dialog.getByLabel(/^Mật khẩu(\s*\*)?$/).fill(password);

  const [loginRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/auth/login',
    ),
    dialog.getByRole('button', { name: 'Đăng nhập' }).click(),
  ]);

  if (!loginRes.ok()) {
    throw new Error(
      `Admin UI login failed with HTTP ${loginRes.status()} ${loginRes.statusText()}`,
    );
  }

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.getByTestId('ops-scope-badge')).toContainText('Toàn chuỗi rạp');
}

/**
 * Navigate inside the Ops shell via the sidebar so the in-memory JWT remains intact.
 */
export async function clickAdminNav(page: Page, label: string): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Điều hướng vận hành' })
    .getByRole('link', { name: label, exact: true })
    .click();
}
