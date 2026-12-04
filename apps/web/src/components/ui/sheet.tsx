import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

/** Accessible mobile slide-over Sheet drawer (shadcn/ui pattern). */
export function Sheet({ open, onClose, title, children, className }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'bg-card border-border flex h-full w-72 max-w-[85vw] flex-col border-l p-5 shadow-2xl',
          className,
        )}
      >
        <div className="mb-4 flex items-center justify-between border-b pb-3">
          <span className="text-sm font-bold">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="text-muted-foreground hover:bg-accent hover:text-foreground rounded-md p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
