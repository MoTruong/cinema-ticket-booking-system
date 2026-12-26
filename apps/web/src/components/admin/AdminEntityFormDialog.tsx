import { useEffect, useId } from 'react';
import type { DefaultValues, FieldValues, Path, PathValue } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError, SubmitButton, TextField } from '@/components/ui/form-field';
import { useFormMutation } from '@/hooks/use-form-mutation';
import { cn } from '@/lib/utils';

export type AdminFieldType =
  'text' | 'number' | 'date' | 'url' | 'textarea' | 'select' | 'checkbox' | 'multi-checkbox';

export interface AdminFieldOption {
  label: string;
  value: string;
}

export interface AdminFieldConfig<TValues extends FieldValues> {
  name: keyof TValues & string;
  label: string;
  type: AdminFieldType;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  options?: readonly AdminFieldOption[];
  min?: number;
  max?: number;
  step?: number;
  rows?: number;
  /** Span 2 columns inside the 2-column form grid. */
  fullWidth?: boolean;
}

export interface AdminEntityFormDialogProps<TValues extends FieldValues> {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  submitLabel: string;
  schema: z.ZodType<TValues>;
  fields: readonly AdminFieldConfig<TValues>[];
  initialValues: TValues;
  /** Normalize raw form state into the DTO expected by `schema` and the API. */
  transformValues?: (values: TValues) => TValues;
  /** Optional hook to auto-populate dependent fields (e.g. slug from name/title). */
  onValuesChange?: (next: TValues, changedField: keyof TValues & string, prev: TValues) => TValues;
  mutateAsync: (values: TValues) => Promise<unknown>;
  onSuccess?: () => void;
  dialogClassName?: string;
}

const CONTROL_CLASS =
  'border-input bg-background focus-visible:ring-ring w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Shared modal form for admin catalog entities (genres, movies, pricing rules, concessions).
 * Uses `useFormMutation` to validate against `@ctbs/shared` Zod schemas and map API field errors.
 */
export function AdminEntityFormDialog<TValues extends FieldValues>({
  open,
  onClose,
  title,
  description,
  submitLabel,
  schema,
  fields,
  initialValues,
  transformValues,
  onValuesChange,
  mutateAsync,
  onSuccess,
  dialogClassName,
}: AdminEntityFormDialogProps<TValues>) {
  const formId = useId();
  const allowedFields = fields.map((f) => f.name);
  const { form, onSubmit, formError, isPending } = useFormMutation<TValues>({
    // transformValues normalizes raw form state before the schema validates it
    schema: transformValues ? z.preprocess((v) => transformValues(v as TValues), schema) : schema,
    defaultValues: initialValues as DefaultValues<TValues>,
    allowedFields,
    mutateAsync,
    onSuccess: () => {
      onSuccess?.();
      onClose();
    },
  });

  const { reset } = form;
  useEffect(() => {
    if (open) reset(initialValues);
  }, [open, initialValues, reset]);

  const values = form.watch();
  const errors = form.formState.errors as Partial<Record<string, { message?: string }>>;

  // Controlled fields so onValuesChange can derive dependent fields (e.g. slug from name).
  function updateField(name: keyof TValues & string, nextValue: unknown) {
    const prev = form.getValues();
    const updated = { ...prev, [name]: nextValue } as TValues;
    const next = onValuesChange ? onValuesChange(updated, name, prev) : updated;
    for (const key of Object.keys(next) as Path<TValues>[]) {
      if (next[key] !== prev[key]) {
        form.setValue(key, next[key] as PathValue<TValues, Path<TValues>>, { shouldDirty: true });
      }
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      className={cn('max-w-2xl', dialogClassName)}
    >
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={isPending} className="space-y-4">
          <FormError>{formError}</FormError>

          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const fieldId = `${formId}-${field.name}`;
              const error = errors[field.name]?.message;
              const rawVal = values[field.name];

              if (
                field.type === 'text' ||
                field.type === 'number' ||
                field.type === 'date' ||
                field.type === 'url'
              ) {
                return (
                  <TextField
                    key={field.name}
                    id={fieldId}
                    type={field.type}
                    label={field.label}
                    required={field.required}
                    placeholder={field.placeholder}
                    hint={field.hint}
                    error={error}
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    className={field.fullWidth ? 'sm:col-span-2' : undefined}
                    value={rawVal === null || rawVal === undefined ? '' : String(rawVal)}
                    onChange={(e) => {
                      const val =
                        field.type === 'number'
                          ? e.target.value === ''
                            ? ''
                            : Number(e.target.value)
                          : e.target.value;
                      updateField(field.name, val);
                    }}
                  />
                );
              }

              if (field.type === 'select') {
                return (
                  <div
                    key={field.name}
                    className={cn('space-y-1.5', field.fullWidth && 'sm:col-span-2')}
                  >
                    <label htmlFor={fieldId} className="text-sm font-medium">
                      {field.label}
                      {field.required && (
                        <span className="text-destructive" aria-hidden>
                          {' '}
                          *
                        </span>
                      )}
                    </label>
                    <select
                      id={fieldId}
                      value={rawVal === null || rawVal === undefined ? '' : String(rawVal)}
                      onChange={(e) => updateField(field.name, e.target.value)}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${fieldId}-error` : undefined}
                      className={cn(CONTROL_CLASS, 'h-10')}
                    >
                      {(field.options ?? []).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {field.hint && !error && (
                      <p className="text-muted-foreground text-xs">{field.hint}</p>
                    )}
                    {error && (
                      <p id={`${fieldId}-error`} className="text-destructive text-xs font-medium">
                        {error}
                      </p>
                    )}
                  </div>
                );
              }

              if (field.type === 'textarea') {
                return (
                  <div
                    key={field.name}
                    className={cn('space-y-1.5', field.fullWidth && 'sm:col-span-2')}
                  >
                    <label htmlFor={fieldId} className="text-sm font-medium">
                      {field.label}
                    </label>
                    <textarea
                      id={fieldId}
                      rows={field.rows ?? 3}
                      placeholder={field.placeholder}
                      value={rawVal === null || rawVal === undefined ? '' : String(rawVal)}
                      onChange={(e) => updateField(field.name, e.target.value)}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${fieldId}-error` : undefined}
                      className={CONTROL_CLASS}
                    />
                    {error && (
                      <p id={`${fieldId}-error`} className="text-destructive text-xs font-medium">
                        {error}
                      </p>
                    )}
                  </div>
                );
              }

              if (field.type === 'checkbox') {
                return (
                  <div
                    key={field.name}
                    className={cn(
                      'flex items-start gap-2 pt-2',
                      field.fullWidth && 'sm:col-span-2',
                    )}
                  >
                    <input
                      id={fieldId}
                      type="checkbox"
                      checked={Boolean(rawVal)}
                      onChange={(e) => updateField(field.name, e.target.checked)}
                      className="border-input text-primary mt-0.5 h-4 w-4 rounded"
                    />
                    <div className="space-y-0.5">
                      <label htmlFor={fieldId} className="text-sm font-medium">
                        {field.label}
                      </label>
                      {field.hint && <p className="text-muted-foreground text-xs">{field.hint}</p>}
                      {error && (
                        <p id={`${fieldId}-error`} className="text-destructive text-xs font-medium">
                          {error}
                        </p>
                      )}
                    </div>
                  </div>
                );
              }

              // multi-checkbox (used for movie genreIds)
              const selected = Array.isArray(rawVal) ? (rawVal as string[]) : [];
              return (
                <div
                  key={field.name}
                  className={cn('space-y-2', field.fullWidth && 'sm:col-span-2')}
                >
                  <p className="text-sm font-medium">
                    {field.label}
                    {field.required && (
                      <span className="text-destructive" aria-hidden>
                        {' '}
                        *
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(field.options ?? []).map((opt) => {
                      const checked = selected.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className={cn(
                            'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                            checked
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-input bg-background text-foreground',
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              const next = checked
                                ? selected.filter((id) => id !== opt.value)
                                : [...selected, opt.value];
                              updateField(field.name, next);
                            }}
                            className="sr-only"
                          />
                          {opt.label}
                        </label>
                      );
                    })}
                  </div>
                  {error && <p className="text-destructive text-xs font-medium">{error}</p>}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <SubmitButton isPending={isPending}>{submitLabel}</SubmitButton>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
