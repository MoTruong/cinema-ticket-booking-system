import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const DEMO_ACCOUNTS = {
  admin: 'admin@cinema.local',
  managerLangDaiHoc: 'manager.langdaihoc@cinema.local',
  staffLangDaiHoc: 'staff.langdaihoc@cinema.local',
  managerTanPhu: 'manager.tanphu@cinema.local',
  staffTanPhu: 'staff.tanphu@cinema.local',
  customer: 'customer@cinema.local',
} as const;

export const SEEDED_CINEMA_NAMES = {
  langDaiHoc: 'AURA Làng Đại Học',
  tanPhu: 'AURA Tân Phú',
} as const;

const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

const vnDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: VN_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const vnTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: VN_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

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

let cachedEnv: Record<string, string> | null = null;

function readEnvFileValues(): Record<string, string> {
  if (cachedEnv) return cachedEnv;
  const e2eEnvPath = resolve(process.cwd(), process.env.E2E_ENV_FILE ?? '.env.e2e');
  const filePath = existsSync(e2eEnvPath) ? e2eEnvPath : resolve(process.cwd(), '.env');
  cachedEnv = parseEnvFile(filePath);
  return cachedEnv;
}

function resolveEnvVar(name: string): string | undefined {
  const fromProcess = process.env[name]?.trim();
  if (fromProcess) return fromProcess;
  const fromFile = readEnvFileValues()[name]?.trim();
  return fromFile || undefined;
}

/**
 * Resolve the Core API base URL (`/api/v1`) for E2E requests without trailing slashes.
 */
export function getE2eApiBaseUrl(): string {
  const raw =
    resolveEnvVar('E2E_API_BASE_URL') ??
    resolveEnvVar('VITE_API_BASE_URL') ??
    `http://localhost:${resolveEnvVar('API_PORT') ?? '3000'}/api/v1`;
  return raw.replace(/\/+$/, '');
}

/**
 * Resolve the seeded demo account password from env without ever exposing its value in errors.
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
 * Format a Date as Vietnam local (`Asia/Ho_Chi_Minh`) `YYYY-MM-DD` date and `HH:mm` time strings.
 */
export function formatVnDateAndTime(date: Date): { date: string; time: string } {
  const vnDate = vnDateFormatter.format(date);
  const parts = vnTimeFormatter.formatToParts(date);
  const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return { date: vnDate, time: `${hour}:${minute}` };
}
