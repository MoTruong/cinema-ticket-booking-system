import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-field';
import { cn } from '@/lib/utils';

export interface ConfirmActionDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  details?: readonly string[];
  warning?: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'default' | 'destructive';
  isPending?: boolean;
  error?: string;
}

/**
 * Confirmation modal for sensitive administrative mutations (locking accounts,
 * promoting/demoting roles, or reassigning cinema scope).
 */
export function ConfirmActionDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  details,
  warning,
  confirmLabel,
  cancelLabel = 'Hủy',
  variant = 'default',
  isPending = false,
  error,
}: ConfirmActionDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!isPending) onClose();
      }}
      title={title}
      description={description}
    >
      <div className="space-y-4">
        {details && details.length > 0 && (
          <ul className="bg-muted/50 space-y-1.5 rounded-lg border px-3.5 py-2.5 text-sm">
            {details.map((line) => (
              <li key={line} className="font-medium">
                {line}
              </li>
            ))}
          </ul>
        )}

        {warning && (
          <div
            role="note"
            className={cn(
              'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm',
              variant === 'destructive'
                ? 'border-destructive/30 bg-destructive/5 text-destructive'
                : 'border-amber-300 bg-amber-50 text-amber-800',
            )}
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{warning}</span>
          </div>
        )}

        <FormError>{error}</FormError>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={variant}
            disabled={isPending}
            aria-busy={isPending}
            onClick={() => void onConfirm()}
          >
            {isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
