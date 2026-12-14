import { useCallback, useState } from 'react';
import type { z } from 'zod';
import type { FieldErrors } from '@/components/ui/form-field';
import { ApiClientError } from '@/lib/api-client';
import { getApiErrorMessage } from '@/lib/form-errors';

/**
 * Extract FieldErrors<T> from an ApiClientError's details payload.
 */
export function extractApiFieldErrors<T extends object>(
  err: unknown,
  allowedFields: readonly (keyof T & string)[],
): { fieldErrors: FieldErrors<T>; formError: string } {
  const formError = getApiErrorMessage(err);
  const fieldErrors: FieldErrors<T> = {};
  if (!(err instanceof ApiClientError) || !err.details) {
    return { fieldErrors, formError };
  }

  const allowed = new Set<string>(allowedFields);
  const assign = (field: string | undefined, msg: string | undefined) => {
    if (field && msg && allowed.has(field) && !fieldErrors[field as keyof T]) {
      fieldErrors[field as keyof T] = msg;
    }
  };

  if (Array.isArray(err.details)) {
    for (const item of err.details as Array<{
      path?: string | string[];
      field?: string;
      message?: string;
    }>) {
      const raw =
        item.field ??
        (Array.isArray(item.path)
          ? item.path[0]
          : typeof item.path === 'string'
            ? item.path
            : undefined);
      assign(raw, item.message);
    }
  } else if (typeof err.details === 'object') {
    const rec = err.details as Record<string, unknown>;
    const source =
      rec.fieldErrors && typeof rec.fieldErrors === 'object'
        ? (rec.fieldErrors as Record<string, unknown>)
        : rec;
    for (const [k, v] of Object.entries(source)) {
      const first = Array.isArray(v) ? v[0] : v;
      if (typeof first === 'string') assign(k, first);
    }
  }

  return { fieldErrors, formError };
}

/**
 * Connects TV3's FormProps<T> components to Zod validation + TanStack Query mutations.
 * Maps both client-side Zod issues and server-side ApiClientError details to inline field errors.
 */
export function useFormMutation<TValues extends object, TResult = unknown>(options: {
  schema: z.ZodType<TValues>;
  allowedFields: readonly (keyof TValues & string)[];
  mutateAsync: (values: TValues) => Promise<TResult>;
  onSuccess?: (result: TResult, values: TValues) => void;
}) {
  const [errors, setErrors] = useState<FieldErrors<TValues>>({});
  const [formError, setFormError] = useState<string | undefined>();
  const [isPending, setIsPending] = useState(false);

  const submit = useCallback(
    async (rawValues: TValues) => {
      setErrors({});
      setFormError(undefined);

      const parsed = options.schema.safeParse(rawValues);
      if (!parsed.success) {
        const nextErrors: FieldErrors<TValues> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (typeof key === 'string' && !nextErrors[key as keyof TValues]) {
            nextErrors[key as keyof TValues] = issue.message;
          }
        }
        setErrors(nextErrors);
        return;
      }

      setIsPending(true);
      try {
        const result = await options.mutateAsync(parsed.data);
        options.onSuccess?.(result, parsed.data);
      } catch (err) {
        const mapped = extractApiFieldErrors<TValues>(err, options.allowedFields);
        setErrors(mapped.fieldErrors);
        setFormError(mapped.formError);
      } finally {
        setIsPending(false);
      }
    },
    [options],
  );

  return { submit, errors, formError, isPending };
}
