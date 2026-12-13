import { useState } from 'react';
import type { FieldErrors } from '@/components/ui/form-field';

// shortcut: fakes validation (empty fields only) and an 800ms request so the forms' error/loading/success
// states can be reviewed without an API; S2-15 replaces every use with Zod + useMutation, then delete this file
export function useDemoSubmit<T extends object>(onSuccess?: (values: T) => void) {
  const [isPending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  const [formError, setFormError] = useState<string>();

  function submit(values: T) {
    const next: FieldErrors<T> = {};
    for (const [key, value] of Object.entries(values)) {
      if (value === '') next[key as keyof T] = 'Vui lòng nhập trường này.';
    }
    setErrors(next);
    setFormError(undefined);
    if (Object.keys(next).length > 0) return;

    setPending(true);
    setTimeout(() => {
      setPending(false);
      if (onSuccess) onSuccess(values);
      else setFormError('Chưa kết nối API (sẽ nối ở S2-15).');
    }, 800);
  }

  return { submit, isPending, errors, formError };
}
