import { Clock } from 'lucide-react';
import { useCountdown } from '@/lib/use-countdown';
import { cn } from '@/lib/utils';

/** "Giữ ghế còn lại mm:ss" card under the summary column (combos + checkout). */
export function HoldTimerCard({ expiresAt }: { expiresAt: string }) {
  const { secondsLeft, label } = useCountdown(Date.parse(expiresAt));
  return (
    <div className="flex items-center justify-between rounded-xl bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
        <span className="text-sm text-gray-700">Giữ ghế còn lại</span>
      </div>
      {/* role=timer is not announced every second; screen readers read it on focus/navigation */}
      <span
        role="timer"
        className={cn(
          'font-mono text-lg font-bold tabular-nums',
          secondsLeft < 60 ? 'text-red-600' : 'text-gray-900',
        )}
      >
        {label}
      </span>
    </div>
  );
}
