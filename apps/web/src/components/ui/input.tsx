import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/** Base shadcn/ui Input. React 19 passes `ref` as a prop, so `{...register('email')}` works directly. */
export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'border-input placeholder:text-muted-foreground focus-visible:ring-ring flex h-10 w-full rounded-md border bg-transparent px-3 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive read-only:opacity-70',
        className,
      )}
      {...props}
    />
  );
}
