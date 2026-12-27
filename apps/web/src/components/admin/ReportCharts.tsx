import type { OccupancyReportResponse, RevenueReportResponse } from '@ctbs/shared';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatVnd } from '@/lib/format';
import { getTimeSlot, TIME_SLOT_LABELS, vnDateKey, type TimeSlot } from '@/lib/vn-time';

export type Bucket = RevenueReportResponse['buckets'][number];
type ShowtimeOccupancy = OccupancyReportResponse['items'][number];

// dataviz reference palette, categorical slots 1–2 in fixed order (validated light-mode set)
export const SERIES = { seats: '#2a78d6', concessions: '#eb6834' } as const;
const GRID = '#e7e5e4';
const AXIS_TICK = { fill: '#52514e', fontSize: 12 };

const compactVnd = new Intl.NumberFormat('vi-VN', { notation: 'compact' });
const formatAxisVnd = (value: number) => compactVnd.format(value);
const formatTooltipVnd = (value: unknown) => formatVnd(Number(value));

/** `2026-12-16` → `16/12`; month keys (`2026-12`) → `12/2026`. */
function shortDateLabel(key: string) {
  const [y, m, d] = key.split('-');
  return d ? `${d}/${m}` : `${m}/${y}`;
}

const DAY_MS = 86_400_000;
const MAX_FILLED_DAYS = 366;

/**
 * The API only returns days that had bookings; add zero buckets for the other days
 * so the time axis keeps an even rhythm and quiet days stay visible.
 */
export function fillDailyBuckets(buckets: Bucket[], from: string, to: string): Bucket[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY_MS) + 1;
  if (!(days > 0) || days > MAX_FILLED_DAYS) return buckets;
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  return Array.from({ length: days }, (_, i) => {
    const key = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
    const [y, m, d] = key.split('-');
    return (
      byKey.get(key) ?? {
        key,
        label: `${d}/${m}/${y}`,
        bookingsCount: 0,
        ticketsSold: 0,
        seatsRevenueVnd: 0,
        concessionsRevenueVnd: 0,
        totalRevenueVnd: 0,
      }
    );
  });
}

/** Stacked bars: ticket + combo revenue per day bucket. */
export function RevenueByDayChart({ buckets }: { buckets: Bucket[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={buckets} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="key"
          tickFormatter={shortDateLabel}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          minTickGap={12}
        />
        <YAxis
          tickFormatter={formatAxisVnd}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={56}
        />
        <Tooltip
          formatter={formatTooltipVnd}
          labelFormatter={(_, payload) => payload?.[0]?.payload?.label ?? ''}
          cursor={{ fill: 'rgba(0,0,0,0.04)' }}
        />
        <Legend iconType="square" wrapperStyle={{ fontSize: 13, color: '#52514e' }} />
        {/* white stroke leaves a 2px gap between stacked segments */}
        <Bar
          dataKey="seatsRevenueVnd"
          name="Tiền vé"
          stackId="revenue"
          fill={SERIES.seats}
          stroke="#fff"
          strokeWidth={1}
          maxBarSize={40}
        />
        <Bar
          dataKey="concessionsRevenueVnd"
          name="Tiền combo"
          stackId="revenue"
          fill={SERIES.concessions}
          stroke="#fff"
          strokeWidth={1}
          radius={[4, 4, 0, 0]}
          maxBarSize={40}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

// dataviz categorical slots 1–5 in fixed order; the "Khác" remainder stays neutral gray
const SLICE_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4'];
const OTHER_COLOR = '#898781';

export interface RevenueSlice {
  name: string;
  value: number;
  fill: string;
}

/** Biggest `limit` buckets by revenue, the rest folded into one "Khác" slice. */
export function revenueSlices(buckets: Bucket[], limit = 5): RevenueSlice[] {
  const sorted = buckets
    .filter((b) => b.totalRevenueVnd > 0)
    .sort((a, b) => b.totalRevenueVnd - a.totalRevenueVnd);
  const slices = sorted
    .slice(0, limit)
    .map((b, i) => ({ name: b.label, value: b.totalRevenueVnd, fill: SLICE_COLORS[i]! }));
  const rest = sorted.slice(limit).reduce((sum, b) => sum + b.totalRevenueVnd, 0);
  return rest > 0 ? [...slices, { name: 'Khác', value: rest, fill: OTHER_COLOR }] : slices;
}

/** Donut of each bucket's (movie or cinema) share of revenue, with a % legend beside it. */
export function TopRevenueChart({ buckets }: { buckets: Bucket[] }) {
  const slices = revenueSlices(buckets);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  return (
    <div className="flex h-full items-center gap-4">
      <div className="h-full min-w-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            {/* white stroke leaves a 2px gap between slices */}
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius="58%"
              outerRadius="90%"
              stroke="#fff"
              strokeWidth={2}
            />
            <Tooltip formatter={formatTooltipVnd} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-1/2 space-y-2 text-sm">
        {slices.map((s) => (
          <li key={s.name} className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: s.fill }} />
            <span className="min-w-0 flex-1 truncate" title={s.name}>
              {s.name}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {percentFmt.format(total ? (s.value / total) * 100 : 0)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const percentFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
/** Seat-weighted, the same way the API computes averageOccupancyRate. */
const seatRate = (sold: number, seats: number) => (seats > 0 ? (sold / seats) * 100 : 0);

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAY_NAMES = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const SLOTS = Object.keys(TIME_SLOT_LABELS) as TimeSlot[];
const SIX_HOURS_MS = 6 * 3_600_000;
// sequential blue 100→700 of the dataviz palette; fixed 20-point bins keep colors comparable across filters
const OCCUPANCY_STEPS = ['#cde2fb', '#86b6ef', '#3987e5', '#1c5cab', '#0d366b'];
const occupancyStep = (rate: number) => OCCUPANCY_STEPS[Math.min(4, Math.floor(rate / 20))];
/** VN date a show belongs to: one at 00:30 counts as the night before, the way cinemas plan. */
const businessDay = (startsAt: string) => vnDateKey(new Date(Date.parse(startsAt) - SIX_HOURS_MS));

export interface WeekSlotCell {
  day: number;
  slot: TimeSlot;
  showtimes: number;
  soldSeats: number;
  totalSeats: number;
  rate: number;
}

/** Occupancy per weekday (Monday first) × time slot, in VN time. */
export function occupancyByWeekSlot(items: ShowtimeOccupancy[]): WeekSlotCell[][] {
  const grid = WEEKDAYS.map((_, day) =>
    SLOTS.map((slot) => ({ day, slot, showtimes: 0, soldSeats: 0, totalSeats: 0, rate: 0 })),
  );
  for (const item of items) {
    const day = (new Date(`${businessDay(item.startsAt)}T00:00:00Z`).getUTCDay() + 6) % 7;
    const cell = grid[day]![SLOTS.indexOf(getTimeSlot(item.startsAt))]!;
    cell.showtimes += 1;
    cell.soldSeats += item.soldSeats;
    cell.totalSeats += item.totalSeats;
  }
  for (const row of grid)
    for (const cell of row) cell.rate = seatRate(cell.soldSeats, cell.totalSeats);
  return grid;
}

const cellText = (c: WeekSlotCell) =>
  `${WEEKDAY_NAMES[c.day]} · ${TIME_SLOT_LABELS[c.slot]}: ${
    c.showtimes ? `lấp đầy ${percentFmt.format(c.rate)}% (${c.showtimes} suất)` : 'chưa có suất'
  }`;

/** Weekday × time-slot heatmap of occupancy, with the busiest and quietest slot spelled out. */
export function OccupancyHeatmap({ items }: { items: ShowtimeOccupancy[] }) {
  const grid = occupancyByWeekSlot(items);
  const used = grid.flat().filter((c) => c.showtimes > 0);
  const busiest = used.reduce((a, b) => (b.rate > a.rate ? b : a), used[0]!);
  const quietest = used.reduce((a, b) => (b.rate < a.rate ? b : a), used[0]!);
  const slotName = (c: WeekSlotCell) =>
    `${WEEKDAY_NAMES[c.day]} · ${TIME_SLOT_LABELS[c.slot].split(' ')[0]} ${percentFmt.format(c.rate)}%`;

  return (
    <div className="flex h-full flex-col gap-3">
      <table className="w-full flex-1 table-fixed border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <th className="w-10" />
            {SLOTS.map((slot) => (
              <th
                key={slot}
                scope="col"
                title={TIME_SLOT_LABELS[slot]}
                className="pb-1 font-normal text-[#52514e]"
              >
                {TIME_SLOT_LABELS[slot].split(' ')[0]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, day) => (
            <tr key={WEEKDAYS[day]}>
              <th scope="row" className="pr-2 text-left font-normal text-[#52514e]">
                {WEEKDAYS[day]}
              </th>
              {row.map((c) => (
                <td
                  key={c.slot}
                  title={cellText(c)}
                  className={c.showtimes ? 'rounded' : 'bg-muted rounded'}
                  style={c.showtimes ? { backgroundColor: occupancyStep(c.rate) } : undefined}
                >
                  <span className="sr-only">{cellText(c)}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <p className="text-muted-foreground">
          Đông nhất: <span className="text-foreground font-semibold">{slotName(busiest)}</span>
          {used.length > 1 && (
            <>
              {' '}
              · Vắng nhất:{' '}
              <span className="text-foreground font-semibold">{slotName(quietest)}</span>
            </>
          )}
        </p>
        <div className="text-muted-foreground flex items-center gap-1" aria-hidden>
          0%
          {OCCUPANCY_STEPS.map((color) => (
            <span key={color} className="h-3 w-5 rounded-sm" style={{ backgroundColor: color }} />
          ))}
          100%
          <span className="bg-muted ml-3 h-3 w-5 rounded-sm" />
          Chưa có suất
        </div>
      </div>
    </div>
  );
}

export interface DailyOccupancy {
  key: string;
  showtimes: number;
  /** null on days without showtimes, so the line breaks instead of dropping to 0%. */
  rate: number | null;
}

/** Seat-weighted occupancy for every day from `from` to `to` (VN business days). */
export function occupancyByDay(
  items: ShowtimeOccupancy[],
  from: string,
  to: string,
): DailyOccupancy[] {
  const byDay = new Map<string, { showtimes: number; sold: number; seats: number }>();
  for (const item of items) {
    const key = businessDay(item.startsAt);
    const d = byDay.get(key) ?? { showtimes: 0, sold: 0, seats: 0 };
    d.showtimes += 1;
    d.sold += item.soldSeats;
    d.seats += item.totalSeats;
    byDay.set(key, d);
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY_MS) + 1;
  return Array.from({ length: Math.min(Math.max(days, 0), MAX_FILLED_DAYS) }, (_, i) => {
    const key = new Date(start + i * DAY_MS).toISOString().slice(0, 10);
    const d = byDay.get(key);
    return { key, showtimes: d?.showtimes ?? 0, rate: d ? seatRate(d.sold, d.seats) : null };
  });
}

/** Daily occupancy line with the period average as a dashed reference. */
export function OccupancyTrendChart({
  days,
  averageRate,
}: {
  days: DailyOccupancy[];
  averageRate: number;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={days} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="key"
          tickFormatter={shortDateLabel}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          minTickGap={12}
        />
        <YAxis
          domain={[0, 'auto']}
          tickFormatter={(v: number) => `${percentFmt.format(v)}%`}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={48}
        />
        <ReferenceLine
          y={averageRate}
          stroke="#8a8985"
          strokeDasharray="4 4"
          label={{
            value: `TB ${percentFmt.format(averageRate)}%`,
            position: 'insideTopRight',
            ...AXIS_TICK,
          }}
        />
        <Tooltip
          content={({ active, payload }) => {
            const d = payload?.[0]?.payload as DailyOccupancy | undefined;
            if (!active || !d) return null;
            return (
              <div className="bg-card rounded-md border px-3 py-2 text-sm shadow-sm">
                <p className="font-semibold">{d.key.split('-').reverse().join('/')}</p>
                <p className="text-muted-foreground">
                  {d.rate === null
                    ? 'Chưa có suất'
                    : `Lấp đầy ${percentFmt.format(d.rate)}% · ${d.showtimes} suất`}
                </p>
              </div>
            );
          }}
        />
        <Line
          dataKey="rate"
          name="Tỷ lệ lấp đầy"
          stroke={SERIES.seats}
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
