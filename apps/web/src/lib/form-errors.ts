import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiClientError } from './api-client';

interface ValidationDetailItem {
  path?: string | string[];
  field?: string;
  message?: string;
}

/**
 * Extract human-readable error message from an unknown error (preferring ApiClientError).
 */
export function getApiErrorMessage(
  err: unknown,
  fallback = 'Đã xảy ra lỗi, vui lòng thử lại.',
): string {
  if (err instanceof ApiClientError) {
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

/**
 * Map server validation details (400/422) onto react-hook-form field errors,
 * and return a form-level error message for alert display.
 */
export function applyApiFormErrors<TFieldValues extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<TFieldValues>,
  allowedFields: readonly (keyof TFieldValues & string)[],
): string {
  const message = getApiErrorMessage(err);
  if (!(err instanceof ApiClientError) || !err.details) {
    return message;
  }

  const allowedSet = new Set<string>(allowedFields);

  const assignFieldError = (fieldName: string | undefined, fieldMsg: string | undefined) => {
    if (!fieldName || !fieldMsg || !allowedSet.has(fieldName)) return;
    setError(fieldName as Path<TFieldValues>, { type: 'server', message: fieldMsg });
  };

  if (Array.isArray(err.details)) {
    for (const item of err.details as ValidationDetailItem[]) {
      const rawField =
        item.field ??
        (Array.isArray(item.path)
          ? item.path[0]
          : typeof item.path === 'string'
            ? item.path
            : undefined);
      assignFieldError(rawField, item.message);
    }
  } else if (typeof err.details === 'object') {
    const record = err.details as Record<string, unknown>;
    if (record.fieldErrors && typeof record.fieldErrors === 'object') {
      for (const [key, val] of Object.entries(record.fieldErrors as Record<string, unknown>)) {
        const firstMsg = Array.isArray(val) ? val[0] : val;
        if (typeof firstMsg === 'string') assignFieldError(key, firstMsg);
      }
    } else {
      for (const [key, val] of Object.entries(record)) {
        const firstMsg = Array.isArray(val) ? val[0] : val;
        if (typeof firstMsg === 'string') assignFieldError(key, firstMsg);
      }
    }
  }

  return message;
}
