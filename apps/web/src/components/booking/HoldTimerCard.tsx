import { Clock, TimerOff } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Dialog } from '@/components/ui/dialog';
import { useCountdown } from '@/lib/use-countdown';
import { cn } from '@/lib/utils';

/** "Giữ ghế còn lại mm:ss" card under the summary column (combos + checkout). */
export function HoldTimerCard({ expiresAt }: { expiresAt: string }) {
  const { secondsLeft, label } = useCountdown(Date.parse(expiresAt));
  const navigate = useNavigate();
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
      {/* modal blocks the page behind it, so an expired hold can't continue; any close goes back to seats */}
      <Dialog
        open={secondsLeft === 0}
        onClose={() => navigate('../seats')}
        title="Hết thời gian giữ ghế"
        description="Ghế bạn chọn đã được trả lại cho khách khác. Vui lòng chọn lại ghế để tiếp tục đặt vé."
        media={<TimerOff className="mx-auto mb-2 h-12 w-12 text-red-600" aria-hidden />}
      >
        <Link
          to="../seats"
          className="bg-brand hover:bg-brand-dark flex w-full items-center justify-center rounded-xl py-3.5 text-sm font-semibold text-white transition-colors"
        >
          Chọn lại ghế
        </Link>
      </Dialog>
    </div>
  );
}
