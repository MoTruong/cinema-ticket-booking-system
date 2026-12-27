import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { AttendeesTable } from '@/components/staff/AttendeesTable';
import { useOpsContext } from '@/hooks/use-ops';
import { useCheckInTicket, useStaffCinemas, useStaffShowtimes } from '@/hooks/use-staff';
import { ApiClientError } from '@/lib/api-client';
import { formatVnDate, formatVnTime } from '@/lib/format';
import { staffApi, type CheckInTicketResponse } from '@/lib/staff-api';
import { nextVnDates, vnDateKey } from '@/lib/vn-time';
import { CalendarDays, ScanLine, TicketCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

type ScanResult =
  { kind: 'success'; ticket: CheckInTicketResponse } | { kind: 'error'; message: string };

const ERROR_MESSAGES: Record<string, string> = {
  ROUTE_NOT_FOUND:
    'Chức năng soát vé chưa khả dụng trên máy chủ hiện tại. Vui lòng liên hệ quản lý.',
  TICKET_ALREADY_CHECKED_IN: 'Vé này đã được soát trước đó.',
  TICKET_SHOWTIME_MISMATCH: 'Vé không thuộc suất chiếu đang chọn.',
  TICKET_NOT_FOUND: 'Không tìm thấy mã vé này.',
  TICKET_CANCELLED: 'Vé đã bị hủy.',
  BOOKING_NOT_CONFIRMED: 'Vé chưa được thanh toán.',
  SHOWTIME_CANCELLED: 'Suất chiếu đã bị hủy.',
  SHOWTIME_ALREADY_COMPLETED: 'Suất chiếu đã kết thúc.',
  CHECK_IN_WINDOW_NOT_OPEN: 'Chưa đến giờ mở soát vé.',
  SHOWTIME_NOT_OPEN_FOR_CHECK_IN: 'Suất chiếu chưa mở soát vé.',
  CHECK_IN_WINDOW_CLOSED: 'Đã hết giờ soát vé.',
  RATE_LIMIT_EXCEEDED: 'Thao tác quá nhanh, vui lòng thử lại sau.',
};

const scanSchema = z.object({ code: z.string().trim().min(1, 'Vui lòng nhập mã vé') });
type ScanValues = z.infer<typeof scanSchema>;

const SELECT_CLASS =
  'border-input bg-card focus-visible:ring-ring h-10 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none';

export function Component() {
  const [params, setParams] = useSearchParams();
  const { role, scope } = useOpsContext();
  const isAdmin = role === 'admin';
  const cinemas = useStaffCinemas(isAdmin);
  const cinemaId = isAdmin ? (params.get('cinemaId') ?? '') : (scope.cinemaId ?? '');
  const date = params.get('date') ?? vnDateKey(new Date());
  const showtimeId = params.get('showtimeId') ?? '';
  const showtimes = useStaffShowtimes(cinemaId, date);
  const activeShowtimeId = showtimes.data?.some((showtime) => showtime.id === showtimeId)
    ? showtimeId
    : '';
  const checkIn = useCheckInTicket();
  const selected = showtimes.data?.find((showtime) => showtime.id === activeShowtimeId);
  const [today = vnDateKey(new Date()), tomorrow = today] = nextVnDates(2);
  const [finding, setFinding] = useState(false);
  const [findMessage, setFindMessage] = useState('');
  const { register, handleSubmit, setValue, setFocus, watch } = useForm<ScanValues>({
    resolver: zodResolver(scanSchema),
    defaultValues: { code: '' },
  });
  const [result, setResult] = useState<ScanResult | null>(null);
  const submitting = useRef(false);

  function choose(next: Record<string, string>) {
    setParams((previous) => {
      const updated = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(next)) {
        if (value) updated.set(key, value);
        else updated.delete(key);
      }
      updated.delete('q');
      updated.delete('status');
      updated.delete('page');
      return updated;
    });
    setResult(null);
    setValue('code', '');
  }

  useEffect(() => {
    if (activeShowtimeId) setFocus('code');
  }, [activeShowtimeId, setFocus]);

  async function findNext() {
    setFinding(true);
    setFindMessage('');
    try {
      const upcoming = (await staffApi.listShowtimes(cinemaId, ''))
        .filter((item) => vnDateKey(item.startsAt) >= today)
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
      if (upcoming) choose({ date: vnDateKey(upcoming.startsAt), showtimeId: upcoming.id });
      else setFindMessage('Chưa có suất chiếu sắp tới. Vui lòng liên hệ quản lý rạp.');
    } catch {
      setFindMessage('Không tải được suất chiếu gần nhất. Vui lòng thử lại.');
    } finally {
      setFinding(false);
    }
  }

  const submit = handleSubmit(async ({ code: ticketQrCode }) => {
    if (!activeShowtimeId || submitting.current) return;
    submitting.current = true;
    try {
      const ticket = await checkIn.mutateAsync({ showtimeId: activeShowtimeId, ticketQrCode });
      setResult({ kind: 'success', ticket });
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? (ERROR_MESSAGES[error.code] ?? 'Không thể soát vé. Vui lòng thử lại.')
          : 'Không thể kết nối để soát vé. Vui lòng thử lại.';
      setResult({ kind: 'error', message });
    } finally {
      submitting.current = false;
      setValue('code', '');
      setFocus('code');
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-primary">
          Vận hành / Soát vé
        </p>
        <h1 className="text-2xl font-bold md:text-3xl">Soát vé khán giả</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {scope.label} · {formatVnDate(`${date}T00:00:00+07:00`)}
        </p>
      </div>
      {!isAdmin && !cinemaId ? (
        <p role="alert">Tài khoản chưa được gán cụm rạp.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            {isAdmin && (
              <label className="flex min-w-0 flex-col gap-1 text-sm">
                Cụm rạp
                <select
                  aria-label="Cụm rạp"
                  className={SELECT_CLASS}
                  value={cinemaId}
                  disabled={checkIn.isPending}
                  onChange={(event) => choose({ cinemaId: event.target.value, showtimeId: '' })}
                >
                  <option value="">Chọn cụm rạp</option>
                  {(cinemas.data ?? []).map((cinema) => (
                    <option key={cinema.id} value={cinema.id}>
                      {cinema.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex gap-2">
              {(
                [
                  [today, 'Hôm nay'],
                  [tomorrow, 'Ngày mai'],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  variant={date === value ? 'default' : 'outline'}
                  disabled={checkIn.isPending}
                  onClick={() => choose({ date: value, showtimeId: '' })}
                >
                  {label}
                </Button>
              ))}
            </div>
            <label className="flex min-w-0 flex-col gap-1 text-sm">
              Ngày chiếu
              <Input
                aria-label="Ngày chiếu"
                type="date"
                value={date}
                disabled={checkIn.isPending}
                onChange={(event) => choose({ date: event.target.value || today, showtimeId: '' })}
              />
            </label>
          </div>
          {cinemas.isError && <p role="alert">Không tải được danh sách rạp.</p>}
          {!cinemaId && (
            <Card className="p-6 text-sm text-muted-foreground">
              Chọn cụm rạp để xem suất chiếu.
            </Card>
          )}
          {cinemaId && (
            <section className="space-y-3" aria-label="Chọn suất chiếu">
              <h2 className="text-sm font-semibold uppercase tracking-wide">Chọn suất chiếu</h2>
              {showtimes.isPending && (
                <p role="status" className="text-sm text-muted-foreground">
                  Đang tải suất chiếu…
                </p>
              )}
              {showtimes.isError && (
                <Card className="p-5">
                  <p role="alert">Không tải được danh sách suất chiếu.</p>
                  <Button
                    variant="outline"
                    className="mt-3"
                    onClick={() => void showtimes.refetch()}
                  >
                    Thử lại
                  </Button>
                </Card>
              )}
              {showtimes.data?.length === 0 && (
                <Card className="flex flex-col items-center gap-3 p-8 text-center">
                  <CalendarDays className="size-9 text-primary" aria-hidden />
                  <h3 className="font-semibold">
                    {date === today ? 'Hôm nay chưa có suất chiếu' : 'Ngày này chưa có suất chiếu'}
                  </h3>
                  <p className="max-w-md text-sm text-muted-foreground">
                    Chọn ngày khác hoặc tìm ngày có suất chiếu gần nhất để bắt đầu soát vé.
                  </p>
                  <Button disabled={finding} onClick={() => void findNext()}>
                    {finding ? 'Đang tìm…' : 'Xem ngày có suất gần nhất'}
                  </Button>
                  {findMessage && (
                    <p role="status" className="text-sm">
                      {findMessage}
                    </p>
                  )}
                </Card>
              )}
              {!!showtimes.data?.length && (
                <>
                  <label className="flex flex-col gap-1 text-sm md:hidden">
                    Suất chiếu
                    <select
                      aria-label="Suất chiếu"
                      value={activeShowtimeId}
                      disabled={checkIn.isPending}
                      className={cn(SELECT_CLASS, 'w-full min-w-0')}
                      onChange={(event) => choose({ showtimeId: event.target.value })}
                    >
                      <option value="">Chọn suất chiếu</option>
                      {showtimes.data.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.movieTitle} · {formatVnTime(item.startsAt)} · {item.screenName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="hidden grid-cols-2 gap-3 md:grid xl:grid-cols-3">
                    {showtimes.data.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === activeShowtimeId}
                        disabled={checkIn.isPending}
                        onClick={() => choose({ showtimeId: item.id })}
                        className={cn(
                          'min-w-0 rounded-xl border bg-card p-4 text-left shadow-sm transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          item.id === activeShowtimeId &&
                            'border-primary bg-secondary ring-1 ring-primary',
                        )}
                      >
                        <span className="block text-lg font-bold text-brand-dark">
                          {formatVnTime(item.startsAt)}
                        </span>
                        <span className="mt-1 block font-semibold">{item.movieTitle}</span>
                        <span className="mt-2 block text-sm text-muted-foreground">
                          {item.screenName} ·{' '}
                          {item.status === 'started' ? 'Đã bắt đầu' : 'Đang mở bán'}
                        </span>
                        {item.id === activeShowtimeId && (
                          <span className="mt-2 block text-xs font-semibold text-primary">
                            ✓ Đang chọn
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
          {selected && (
            <>
              <Card className="overflow-hidden border-purple-200">
                <div className="flex items-center gap-3 border-b bg-secondary/60 px-5 py-4">
                  <ScanLine className="size-6 shrink-0 text-primary" aria-hidden />
                  <div className="min-w-0">
                    <h2 className="font-semibold">{selected.movieTitle}</h2>
                    <p className="text-sm text-muted-foreground">
                      {formatVnTime(selected.startsAt)} · {selected.screenName}
                    </p>
                  </div>
                </div>
                <div className="space-y-4 p-5">
                  <form
                    noValidate
                    onSubmit={(event) => void submit(event)}
                    className="flex flex-col gap-3 sm:flex-row sm:items-end"
                  >
                    <label className="flex min-w-0 flex-1 flex-col gap-2 text-sm font-medium">
                      Mã vé
                      <Input
                        {...register('code')}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="Quét hoặc nhập mã vé"
                        disabled={checkIn.isPending}
                        className="h-12 bg-background text-base"
                      />
                    </label>
                    <Button
                      type="submit"
                      className="h-12 px-6"
                      disabled={!watch('code').trim() || checkIn.isPending}
                    >
                      <TicketCheck className="size-4" aria-hidden />
                      {checkIn.isPending ? 'Đang soát…' : 'Soát vé'}
                    </Button>
                  </form>
                  <p className="text-xs text-muted-foreground">
                    Máy quét USB hoặc bàn phím: nhập mã vé, nhấn Enter để xác nhận.
                  </p>
                  <div aria-live="polite" role={result?.kind === 'error' ? 'alert' : 'status'}>
                    {result?.kind === 'success' && (
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
                        ✓ Vé hợp lệ: ghế {result.ticket.seatCode} ·{' '}
                        {result.ticket.seatType.toUpperCase()} · {result.ticket.customerName} ·{' '}
                        {result.ticket.movieTitle}.
                      </p>
                    )}
                    {result?.kind === 'error' && (
                      <p className="rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-destructive">
                        {result.message}
                      </p>
                    )}
                  </div>
                </div>
              </Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">Khán giả suất chiếu</h2>
                <Link
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  to={`/staff/showtimes/${activeShowtimeId}/attendees`}
                >
                  Xem danh sách khán giả
                </Link>
              </div>
              <AttendeesTable showtimeId={activeShowtimeId} />
            </>
          )}
        </>
      )}
    </div>
  );
}
