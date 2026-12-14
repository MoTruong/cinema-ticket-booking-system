import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { BOOKING_CONTAINER } from './layout';

export const BOOKING_STEPS = ['Chọn ghế', 'Bắp nước', 'Xác nhận thông tin', 'Thanh toán'];

function Stepper({ active }: { active: number }) {
  return (
    <ol aria-label="Các bước đặt vé" className="flex w-full shrink-0 items-center gap-2 lg:w-auto">
      {BOOKING_STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === active ? 'step' : undefined}
          className={cn(
            'flex items-center gap-2',
            i < BOOKING_STEPS.length - 1 && 'flex-1 lg:flex-none',
          )}
        >
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                i <= active ? 'bg-purple-600' : 'border-2 border-gray-300',
              )}
            >
              {i < active ? (
                <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} aria-hidden />
              ) : (
                <span
                  className={cn('text-xs font-bold', i === active ? 'text-white' : 'text-gray-500')}
                >
                  {i + 1}
                </span>
              )}
            </span>
            <span
              className={cn(
                'text-xs whitespace-nowrap',
                // other steps hide on phones but stay readable to screen readers
                i !== active && 'sr-only sm:not-sr-only',
                i === active ? 'font-bold text-purple-700' : 'text-gray-500',
              )}
            >
              {step}
              {i < active && <span className="sr-only"> (đã xong)</span>}
            </span>
          </span>
          {i < BOOKING_STEPS.length - 1 && (
            <span
              aria-hidden
              className={cn(
                'h-px min-w-3 flex-1 lg:w-8 lg:flex-none',
                i < active ? 'bg-purple-300' : 'bg-gray-200',
              )}
            />
          )}
        </li>
      ))}
    </ol>
  );
}

interface BookingNavProps {
  backTo: string;
  backLabel: string;
  step: number;
  /** Extra info beside the back link (movie details); hidden on phones to keep the bar short. */
  children?: ReactNode;
}

/** White bar under the header on every booking step: back link + compact 4-step progress. */
export function BookingNav({ backTo, backLabel, step, children }: BookingNavProps) {
  return (
    <div className="border-b border-gray-100 bg-white shadow-sm">
      <div
        className={cn(
          BOOKING_CONTAINER,
          'flex flex-col items-start gap-3 py-3 lg:flex-row lg:items-center lg:gap-4',
        )}
      >
        <div className="flex min-w-0 items-center gap-4 lg:flex-1">
          <Link
            to={backTo}
            className="flex shrink-0 items-center gap-1 text-sm whitespace-nowrap text-gray-600 transition-colors hover:text-purple-700"
          >
            <span aria-hidden>←</span> {backLabel}
          </Link>
          {children && <div className="hidden md:contents">{children}</div>}
        </div>
        <Stepper active={step} />
      </div>
    </div>
  );
}
