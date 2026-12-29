import type { PaginationMeta } from '@ctbs/shared';

/**
 * Escape LIKE/ILIKE wildcard characters (\\, %, _) for safe parameterized pattern matching.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/**
 * Normalize Vietnamese text for accent-insensitive, case-insensitive,
 * Unicode-form-independent (NFC/NFD), and whitespace-collapsed search.
 */
export function normalizeVietnameseSearch(value: string, lowercase = true): string {
  const normalized = value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\s+/g, ' ')
    .trim();
  return lowercase ? normalized.toLowerCase() : normalized;
}

/**
 * Build standard pagination metadata from page, pageSize, and totalItems.
 */
export function buildPaginationMeta(
  page: number,
  pageSize: number,
  totalItems: number,
): PaginationMeta {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize),
  };
}

/**
 * Normalize a database timestamp value into a canonical UTC ISO-8601 string.
 */
export function toIsoDateTime(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Format a nullable database timestamp value into a canonical UTC ISO-8601 string or null.
 */
export function toNullableIsoDateTime(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toIsoDateTime(value);
}

/**
 * Format a PostgreSQL DATE value (string or node-pg local Date) into YYYY-MM-DD
 * without shifting the calendar day under non-UTC process timezones.
 */
export function toIsoDate(value: Date | string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format a nullable PostgreSQL DATE value into YYYY-MM-DD or null.
 */
export function toNullableIsoDate(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toIsoDate(value);
}
