import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type BaseSyntheticEvent } from 'react';
import { useForm, type DefaultValues, type FieldValues } from 'react-hook-form';
import type { z } from 'zod';
import { applyApiFormErrors } from '@/lib/form-errors';

/**
 * react-hook-form + zodResolver wired to a TanStack Query mutation.
 * Zod issues become field errors; ApiClientError details are mapped via `applyApiFormErrors`.
 */
export function useFormMutation<TValues extends FieldValues, TResult = unknown>(options: {
  schema: z.ZodType<TValues>;
  defaultValues?: DefaultValues<TValues>;
  /** Reactive values (e.g. data loaded after mount); fields the user has edited are kept on reset. */
  values?: TValues;
  allowedFields: readonly (keyof TValues & string)[];
  mutateAsync: (values: TValues) => Promise<TResult>;
  onSuccess?: (result: TResult, values: TValues) => void;
}) {
  const form = useForm<TValues, unknown, TValues>({
    // Fields hold raw input; schemas may coerce/preprocess it, so the input type is not TValues.
    resolver: zodResolver(options.schema as z.ZodType<TValues, TValues>),
    defaultValues: options.defaultValues,
    values: options.values,
    // a background refetch must not wipe what the user is typing
    resetOptions: { keepDirtyValues: true },
  });
  const [formError, setFormError] = useState<string | undefined>();

  const submit = form.handleSubmit(async (values) => {
    setFormError(undefined);
    try {
      const result = await options.mutateAsync(values);
      options.onSuccess?.(result, values);
    } catch (err) {
      setFormError(applyApiFormErrors(err, form.setError, options.allowedFields));
    }
  });

  return {
    form,
    onSubmit: (e?: BaseSyntheticEvent) => void submit(e),
    formError,
    isPending: form.formState.isSubmitting,
  };
}
