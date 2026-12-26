import type { RevenueReportResponse } from '@ctbs/shared';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatVnd } from '@/lib/format';

export type Bucket = RevenueReportResponse['buckets'][number];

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

const truncate = (text: string, max = 18) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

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

/** Horizontal bars of total revenue per bucket (movie or cinema), biggest first. */
export function TopRevenueChart({ buckets, limit = 5 }: { buckets: Bucket[]; limit?: number }) {
  const rows = [...buckets].sort((a, b) => b.totalRevenueVnd - a.totalRevenueVnd).slice(0, limit);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
        {/* values are printed at the bar ends, so the x-axis and grid would only repeat them */}
        <XAxis type="number" hide />
        <YAxis
          type="category"
          dataKey="label"
          tickFormatter={(v: string) => truncate(v)}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          width={130}
        />
        <Tooltip formatter={formatTooltipVnd} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
        <Bar
          dataKey="totalRevenueVnd"
          name="Doanh thu"
          fill={SERIES.seats}
          radius={[0, 4, 4, 0]}
          maxBarSize={24}
        >
          <LabelList
            dataKey="totalRevenueVnd"
            position="right"
            formatter={(v: unknown) => formatAxisVnd(Number(v))}
            style={{ fill: '#0b0b0b', fontSize: 12 }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
