import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface DialogProps {
  open: boolean;
  /** Called on Esc, backdrop click, the close button, or `dialog.close()`. */
  onClose: () => void;
  title: string;
  description?: ReactNode;
  /** Decorative image above the title; switches the header to a centred, larger title. */
  media?: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** Modal built on native `<dialog>`: showModal() gives focus trap, Esc and inert background for free. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  media,
  children,
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // a click whose target is the <dialog> itself landed on the ::backdrop
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className={cn(
        // preflight sets margin:0 on every element, so re-centre explicitly
        'bg-card text-card-foreground m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border p-0 shadow-xl backdrop:bg-black/70',
        className,
      )}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Đóng"
        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring absolute top-3 right-3 rounded-full p-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <X className="h-5 w-5" aria-hidden />
      </button>
      <div className="space-y-4 p-5">
        <div className={cn('space-y-1.5', media ? 'text-center' : 'pr-8')}>
          {media}
          <h2
            id={titleId}
            className={media ? 'text-brand-dark text-2xl font-bold' : 'text-lg font-semibold'}
          >
            {title}
          </h2>
          {description && (
            <div id={descId} className="text-muted-foreground text-sm">
              {description}
            </div>
          )}
        </div>
        {children}
      </div>
    </dialog>
  );
}
