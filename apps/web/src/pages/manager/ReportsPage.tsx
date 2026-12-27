import type { OccupancyReportResponse } from '@ctbs/shared';
import { ArrowDown, ArrowUp, ChevronDown, Minus } from 'lucide-react';
import type { ReactNode, SelectHTMLAttributes } from 'react';
import { useSearchParams } from 'react-router';
import {
  AdminTable,
  readTableQuery,
  SELECT_CLASS,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import {
  fillDailyBuckets,
  occupancyByDay,
  OccupancyHeatmap,
  OccupancyTrendChart,
  RevenueByDayChart,
  SERIES,
  TopRevenueChart,
} from '@/components/admin/ReportCharts';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useCinemasQuery, useMoviesQuery } from '@/hooks/use-catalog';
import { useOpsContext } from '@/hooks/use-ops';
import { useOccupancyReportQuery, useRevenueReportQuery } from '@/hooks/use-reports';
import { getApiErrorMessage } from '@/lib/form-errors';
import { formatVnd, formatVnDate, formatVnTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { vnDateKey } from '@/lib/vn-time';

type OccupancyItem = OccupancyReportResponse['items'][number];

const DEFAULT_RANGE_DAYS = 30;
const EMPTY_TEXT = 'Chưa có dữ liệu trong khoảng này';
const percent = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const count = new Intl.NumberFormat('vi-VN');

const DAY_MS = 86_400_000;
// Vietnam has no DST, so whole-day steps from midnight UTC of a VN date are exact
const addDays = (key: string, days: number) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const daysInRange = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;

/** Last 30 days ending today, in Asia/Ho_Chi_Minh. */
function defaultRange(now = new Date()) {
  const to = vnDateKey(now);
  return { from: addDays(to, -(DEFAULT_RANGE_DAYS - 1)), to };
}

/** The same number of days right before `from`, used as the comparison period. */
function previousRange(from: string, to: string) {
  const days = daysInRange(from, to);
  return { from: addDays(from, -days), to: addDays(from, -1), days };
}

const shortDate = (key: string) => key.split('-').reverse().slice(0, 2).join('/');

/**
 * Change vs the previous period: relative % for amounts, percentage points for rates.
 * Color carries direction only together with the arrow and the signed text.
 */
function Delta({
  current,
  previous,
  points = false,
  period,
}: {
  current: number;
  previous: number | undefined;
  points?: boolean;
  period: { from: string; to: string; days: number };
}) {
  if (previous === undefined) return <p className="mt-1 h-5" />;
  const range = `${shortDate(period.from)}–${shortDate(period.to)}`;
  if (!points && previous === 0) {
    return (
      <p className="text-muted-foreground mt-1 text-sm" title={range}>
        {current === 0 ? 'Không đổi' : 'Kỳ trước chưa phát sinh'} so với {period.days} ngày trước
      </p>
    );
  }
  const change = points ? current - previous : ((current - previous) / previous) * 100;
  const rounded = Math.round(change * 10) / 10;
  const Icon = rounded > 0 ? ArrowUp : rounded < 0 ? ArrowDown : Minus;
  const tone =
    rounded > 0 ? 'text-emerald-700' : rounded < 0 ? 'text-destructive' : 'text-muted-foreground';
  return (
    <p className="mt-1 flex items-center gap-1 text-sm" title={range}>
      <span className={cn('inline-flex items-center gap-0.5 font-semibold', tone)}>
        <Icon className="size-3.5" aria-hidden />
        {rounded > 0 ? '+' : rounded < 0 ? '−' : ''}
        {percent.format(Math.abs(rounded))}
        {points ? ' điểm %' : '%'}
      </span>
      <span className="text-muted-foreground">so với {period.days} ngày trước</span>
    </p>
  );
}

function StatTile({
  label,
  value,
  delta,
  children,
}: {
  label: string;
  value: ReactNode;
  delta: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="bg-card flex flex-col rounded-2xl border p-5 shadow-sm">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {delta}
      {children && <div className="text-muted-foreground mt-auto pt-3 text-xs">{children}</div>}
    </div>
  );
}

/** Thin bar: filled share on a lighter track of the same hue. */
function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full"
      style={{ backgroundColor: `${SERIES.seats}26` }}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.min(value, 100)}%`, backgroundColor: SERIES.seats }}
      />
    </div>
  );
}

/** Ticket vs combo split of total revenue, same colors as the daily chart. */
function RevenueSplit({ seats, concessions }: { seats: number; concessions: number }) {
  const total = seats + concessions;
  const parts = [
    { label: 'Tiền vé', value: seats, color: SERIES.seats },
    { label: 'Tiền combo', value: concessions, color: SERIES.concessions },
  ];
  return (
    <div className="mt-auto space-y-2 pt-4">
      <div className="bg-muted flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {total > 0 &&
          parts.map(
            (p) =>
              p.value > 0 && (
                <div
                  key={p.label}
                  style={{ flexGrow: p.value, backgroundColor: p.color }}
                  className="first:rounded-l-full last:rounded-r-full"
                />
              ),
          )}
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: p.color }}
              aria-hidden
            />
            <span className="text-muted-foreground">{p.label}</span>
            <span className="font-semibold">{formatVnd(p.value)}</span>
            {total > 0 && (
              <span className="text-muted-foreground">
                ({percent.format((p.value / total) * 100)}%)
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Native select with its own chevron, so the arrow sits at the same inset as the text. */
function FilterSelect({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cn(
          SELECT_CLASS,
          'w-full appearance-none pr-9 disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
        {...props}
      />
      <ChevronDown
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
        aria-hidden
      />
    </div>
  );
}

/** Fixed-height chart frame so loading → data never shifts the layout. */
function ChartPanel({
  title,
  isLoading,
  isEmpty,
  children,
}: {
  title: string;
  isLoading: boolean;
  isEmpty: boolean;
  children: ReactNode;
}) {
  return (
    <section className="bg-card rounded-2xl border p-5 shadow-sm">
      <h2 className="mb-3 font-semibold">{title}</h2>
      <div className="h-72">
        {isLoading ? (
          <div className="bg-muted h-full animate-pulse rounded-lg" aria-hidden />
        ) : isEmpty ? (
          <p className="text-muted-foreground flex h-full items-center justify-center text-sm">
            {EMPTY_TEXT}
          </p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

const columns: AdminTableColumn<OccupancyItem>[] = [
  { header: 'Phim', render: (r) => <span className="font-medium">{r.movieTitle}</span> },
  {
    header: 'Rạp / Phòng',
    render: (r) => (
      <div>
        <div className="font-medium">{r.cinemaName}</div>
        <div className="text-muted-foreground text-xs">{r.screenName}</div>
      </div>
    ),
  },
  {
    header: 'Suất chiếu',
    render: (r) => (
      <div className="whitespace-nowrap">
        <div>{formatVnDate(r.startsAt)}</div>
        <div className="text-muted-foreground text-xs">{formatVnTime(r.startsAt)}</div>
      </div>
    ),
  },
  {
    header: 'Ghế đã bán',
    className: 'text-right',
    render: (r) => (
      <span className="tabular-nums">
        {count.format(r.soldSeats)} / {count.format(r.totalSeats)}
      </span>
    ),
  },
  {
    header: 'Lấp đầy',
    className: 'text-right',
    render: (r) => (
      <div className="flex items-center justify-end gap-2">
        <div className="w-16">
          <Meter value={r.occupancyRate} label={`Lấp đầy ${r.movieTitle}`} />
        </div>
        <span className="w-12 tabular-nums">{percent.format(r.occupancyRate)}%</span>
      </div>
    ),
  },
];

/** Revenue & occupancy dashboard: /manager/reports (own cinema) and /admin/dashboard (whole chain). */
export function Component() {
  const [params, setParams] = useSearchParams();
  const { role, scope } = useOpsContext();
  const isAdmin = role === 'admin';

  const fallback = defaultRange();
  const from = params.get('from') || fallback.from;
  const to = params.get('to') || fallback.to;
  const movieId = params.get('movieId') ?? '';
  // managers are always pinned to their own cinema, whatever the URL says
  const cinemaId = isAdmin ? (params.get('cinemaId') ?? '') : (scope.cinemaId ?? '');
  const rangeValid = from <= to;
  const canQuery = rangeValid && (isAdmin || Boolean(scope.cinemaId));

  const filters = {
    from,
    to,
    cinemaId: cinemaId || undefined,
    movieId: movieId || undefined,
  };
  const daily = useRevenueReportQuery(filters, 'day', canQuery);
  const byMovie = useRevenueReportQuery(filters, 'movie', canQuery);
  const showCinemaChart = isAdmin && !cinemaId;
  const byCinema = useRevenueReportQuery(filters, 'cinema', canQuery && showCinemaChart);
  const occupancy = useOccupancyReportQuery(filters, canQuery);
  const prevPeriod = previousRange(from, to);
  const prevFilters = { ...filters, from: prevPeriod.from, to: prevPeriod.to };
  // comparison only adds context: if it fails the deltas are simply left out
  const prevDaily = useRevenueReportQuery(prevFilters, 'day', canQuery);
  const prevOccupancy = useOccupancyReportQuery(prevFilters, canQuery);

  const cinemasQuery = useCinemasQuery();
  const moviesQuery = useMoviesQuery({ limit: 100 });

  function setFilter(key: string, value: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete('page');
        return next;
      },
      { replace: true },
    );
  }

  const title = isAdmin ? 'Tổng quan chuỗi rạp' : 'Báo cáo cụm rạp';

  if (!isAdmin && !scope.cinemaId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{title}</h1>
        <FormError>Tài khoản Manager chưa được gán cụm rạp. Vui lòng liên hệ Admin.</FormError>
      </div>
    );
  }

  const failed = [daily, byMovie, byCinema, occupancy].find((q) => q.isError);
  const summary = daily.data?.summary;
  const prevSummary = prevDaily.data?.summary;
  const avgOrder =
    summary && summary.totalBookings > 0
      ? Math.round(summary.totalRevenueVnd / summary.totalBookings)
      : undefined;
  const prevAvgOrder = prevSummary
    ? prevSummary.totalBookings > 0
      ? Math.round(prevSummary.totalRevenueVnd / prevSummary.totalBookings)
      : 0
    : undefined;
  const occupancyItems = occupancy.data?.items ?? [];
  const { page, pageSize } = readTableQuery(params);
  const pageRows = occupancyItems.slice((page - 1) * pageSize, page * pageSize);
  const kpiLoading = daily.isPending || occupancy.isPending;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{title}</h1>

      <section
        aria-label="Bộ lọc báo cáo"
        className="bg-card grid gap-3 rounded-2xl border p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="space-y-1.5 text-sm font-medium">
          <span>Từ ngày</span>
          <Input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFilter('from', e.target.value)}
          />
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Đến ngày</span>
          <Input
            type="date"
            value={to}
            min={from}
            onChange={(e) => setFilter('to', e.target.value)}
          />
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Cụm rạp</span>
          {isAdmin ? (
            <FilterSelect value={cinemaId} onChange={(e) => setFilter('cinemaId', e.target.value)}>
              <option value="">Tất cả cụm rạp</option>
              {(cinemasQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FilterSelect>
          ) : (
            <FilterSelect value={cinemaId} disabled>
              <option value={cinemaId}>{scope.label.replace(/^Cụm rạp: /, '')}</option>
            </FilterSelect>
          )}
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span>Phim</span>
          <FilterSelect value={movieId} onChange={(e) => setFilter('movieId', e.target.value)}>
            <option value="">Tất cả phim</option>
            {(moviesQuery.data?.items ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </FilterSelect>
        </label>
      </section>

      {!rangeValid && <FormError>Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</FormError>}

      {failed && (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4"
        >
          <p className="text-destructive text-sm">{getApiErrorMessage(failed.error)}</p>
          <Button
            variant="outline"
            onClick={() => {
              for (const q of [daily, byMovie, byCinema, occupancy])
                if (q.isError) void q.refetch();
            }}
          >
            Thử lại
          </Button>
        </div>
      )}

      {canQuery && (
        <>
          <div
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
            aria-busy={kpiLoading || undefined}
          >
            {/* headline metric: first in reading order and the largest figure on the page */}
            <div className="bg-card flex flex-col rounded-2xl border p-5 shadow-sm sm:col-span-2">
              <p className="text-muted-foreground text-sm">Tổng doanh thu</p>
              <p className="mt-1 text-4xl font-bold tracking-tight lg:text-5xl">
                {summary ? formatVnd(summary.totalRevenueVnd) : '—'}
              </p>
              {summary && (
                <>
                  <Delta
                    current={summary.totalRevenueVnd}
                    previous={prevSummary?.totalRevenueVnd}
                    period={prevPeriod}
                  />
                  <RevenueSplit
                    seats={summary.totalSeatsRevenueVnd}
                    concessions={summary.totalConcessionsRevenueVnd}
                  />
                </>
              )}
            </div>
            <StatTile
              label="Số vé bán"
              value={summary ? count.format(summary.totalTicketsSold) : '—'}
              delta={
                summary && (
                  <Delta
                    current={summary.totalTicketsSold}
                    previous={prevSummary?.totalTicketsSold}
                    period={prevPeriod}
                  />
                )
              }
            >
              {summary && `Từ ${count.format(summary.totalBookings)} đơn đặt vé`}
            </StatTile>
            <StatTile
              label="Giá trị TB mỗi đơn"
              value={avgOrder !== undefined ? formatVnd(avgOrder) : '—'}
              delta={
                avgOrder !== undefined && (
                  <Delta current={avgOrder} previous={prevAvgOrder} period={prevPeriod} />
                )
              }
            >
              Doanh thu ÷ số đơn đặt vé
            </StatTile>
            <StatTile
              label="Tỷ lệ lấp đầy TB"
              value={
                occupancy.data ? `${percent.format(occupancy.data.averageOccupancyRate)}%` : '—'
              }
              delta={
                occupancy.data && (
                  <Delta
                    points
                    current={occupancy.data.averageOccupancyRate}
                    previous={prevOccupancy.data?.averageOccupancyRate}
                    period={prevPeriod}
                  />
                )
              }
            >
              {occupancy.data && (
                <div className="space-y-2">
                  <Meter value={occupancy.data.averageOccupancyRate} label="Tỷ lệ lấp đầy TB" />
                  <p>
                    {count.format(occupancy.data.totalSoldSeats)} /{' '}
                    {count.format(occupancy.data.totalSeats)} ghế ·{' '}
                    {count.format(occupancy.data.totalShowtimes)} suất
                  </p>
                </div>
              )}
            </StatTile>
          </div>

          <ChartPanel
            title="Doanh thu theo ngày"
            isLoading={daily.isPending}
            isEmpty={!daily.data?.buckets.length}
          >
            <RevenueByDayChart buckets={fillDailyBuckets(daily.data?.buckets ?? [], from, to)} />
          </ChartPanel>

          <div className={cn('grid gap-4', showCinemaChart && 'lg:grid-cols-2')}>
            <ChartPanel
              title="Tỷ trọng doanh thu theo phim"
              isLoading={byMovie.isPending}
              isEmpty={!byMovie.data?.buckets.length}
            >
              <TopRevenueChart buckets={byMovie.data?.buckets ?? []} />
            </ChartPanel>
            {showCinemaChart && (
              <ChartPanel
                title="Tỷ trọng doanh thu theo cụm rạp"
                isLoading={byCinema.isPending}
                isEmpty={!byCinema.data?.buckets.length}
              >
                <TopRevenueChart buckets={byCinema.data?.buckets ?? []} />
              </ChartPanel>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartPanel
              title="Tỷ lệ lấp đầy theo ngày"
              isLoading={occupancy.isPending}
              isEmpty={!occupancyItems.length}
            >
              <OccupancyTrendChart
                days={occupancyByDay(occupancyItems, from, to)}
                averageRate={occupancy.data?.averageOccupancyRate ?? 0}
              />
            </ChartPanel>
            <ChartPanel
              title="Lấp đầy theo thứ và khung giờ"
              isLoading={occupancy.isPending}
              isEmpty={!occupancyItems.length}
            >
              <OccupancyHeatmap items={occupancyItems} />
            </ChartPanel>
          </div>

          <div className="space-y-3">
            <h2 className="font-semibold">Tỷ lệ lấp đầy theo suất chiếu</h2>
            <AdminTable
              rows={pageRows}
              rowKey={(r) => r.showtimeId}
              columns={columns}
              total={occupancyItems.length}
              unit="suất chiếu"
              isLoading={occupancy.isPending}
              isError={occupancy.isError}
            />
          </div>
        </>
      )}
    </div>
  );
}
