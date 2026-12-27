import { Eye, EyeOff, Loader2 } from 'lucide-react';
import {
  useId,
  useState,
  type BaseSyntheticEvent,
  type ComponentProps,
  type ReactNode,
} from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// shortcut: still used by UserFormDialog (#69) until it moves to react-hook-form; drop it then.
export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** Props every presentational form takes; fed by `useFormMutation` (react-hook-form + zod). */
export interface FormProps<T extends FieldValues> {
  form: UseFormReturn<T, unknown, T>;
  onSubmit: (e?: BaseSyntheticEvent) => void;
  isPending?: boolean;
  /** API error not tied to one field (e.g. wrong credentials). */
  formError?: string;
}

export type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  /** Shown under the input and linked via aria-describedby; also marks the input invalid. */
  error?: string;
  hint?: string;
};

/** Label + Input + inline error. `type="password"` adds a show/hide toggle. */
export function TextField({ label, error, hint, id, type, className, ...props }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === 'password';
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
        {props.required && (
          <span className="text-destructive" aria-hidden>
            {' '}
            *
          </span>
        )}
      </label>
      <div className="relative">
        <Input
          id={inputId}
          type={isPassword && showPassword ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(isPassword && 'pr-10')}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={showPassword}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute inset-y-0 right-0 grid w-10 place-items-center rounded-md focus-visible:ring-2 focus-visible:outline-none"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {hint && !error && (
        <p id={`${inputId}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="text-destructive text-xs font-medium">
          {error}
        </p>
      )}
    </div>
  );
}

/** Submit button with a spinner; disabled while the request is in flight. */
export function SubmitButton({
  isPending,
  disabled,
  className,
  children,
}: {
  isPending?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Button
      type="submit"
      disabled={isPending || disabled}
      aria-busy={isPending}
      className={className}
    >
      {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}

/** Form-level error banner (API errors that belong to no single field). */
export function FormError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm"
    >
      {children}
    </p>
  );
}
