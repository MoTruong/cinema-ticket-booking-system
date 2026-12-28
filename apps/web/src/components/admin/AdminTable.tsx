import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Loader2, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export const PAGE_SIZES = [5, 10, 20] as const;

export const SELECT_CLASS =
  'border-input bg-background focus-visible:ring-ring h-10 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none';

/** Reads ?q=&page=&pageSize= the same way AdminTable does, so the page fetches what the table shows. */
export function readTableQuery(params: URLSearchParams) {
  const size = Number(params.get('pageSize'));
  return {
    q: params.get('q') ?? '',
    page: Math.max(1, Math.floor(Number(params.get('page'))) || 1),
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : PAGE_SIZES[0],
  };
}

// theme has no success/warning tokens yet, so green/amber use the Tailwind palette
const TONES = {
  green: 'bg-emerald-100 text-emerald-700',
  amber: 'bg-amber-100 text-amber-700',
  red: 'bg-destructive/10 text-destructive',
  purple: 'bg-primary/10 text-brand-dark',
  gray: 'bg-muted text-muted-foreground',
} as const;

export type StatusTone = keyof typeof TONES;

/** Status pill for table cells; each screen maps its own statuses to a tone. */
export function StatusBadge({
  tone = 'gray',
  children,
}: {
  tone?: StatusTone;
  children: ReactNode;
}) {
  return (
    <Badge className={cn('border-transparent px-3 py-1 whitespace-nowrap', TONES[tone])}>
      {children}
    </Badge>
  );
}

export interface AdminTableColumn<T> {
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

export interface AdminTableProps<T> {
  /** Current page of rows, already filtered and sliced by the server. */
  rows: T[];
  rowKey: (row: T) => string | number;
  columns: AdminTableColumn<T>[];
  renderMobileRow?: (row: T) => ReactNode;
  /** Total matching rows on the server (not just this page). */
  total: number;
  /** Footer noun, e.g. "đơn", "phim". */
  unit: string;
  isLoading?: boolean;
  isError?: boolean;
  search?: { placeholder: string };
  /** Each select writes its value to ?<param>=; the empty option means "all". */
  selects?: {
    label: string;
    param: string;
    options: { label: string; value: string }[];
    className?: string;
    clears?: string[];
  }[];
  extra?: ReactNode;
  addLabel?: string;
  onAdd?: () => void;
}

export function AdminTable<T>({
  rows,
  rowKey,
  columns,
  renderMobileRow,
  total,
  unit,
  isLoading,
  isError,
  search,
  selects,
  extra,
  addLabel,
  onAdd,
}: AdminTableProps<T>) {
  const [params, setParams] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function update(next: Record<string, string>, replace = false) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(next)) {
          if (value) p.set(key, value);
          else p.delete(key);
        }
        return p;
      },
      { replace },
    );
  }

  // Keep the input in sync when browser history or another link changes ?q=.
  const [text, setText] = useState(q);
  useEffect(() => {
    setText(q);
  }, [q]);
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => update({ q: text.trim(), page: '' }, true), 300);
    return () => clearTimeout(timer);
  }, [text, q]);

  // a stale ?page= past the end (bookmark, rows deleted) jumps to the last real page
  useEffect(() => {
    if (!isLoading && !isError && total > 0 && page > totalPages) {
      update({ page: String(totalPages) }, true);
    }
  }, [isLoading, isError, total, page, totalPages]);

  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i);

  let status: ReactNode = null;
  if (isLoading) {
    status = (
      <span className="inline-flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Đang tải dữ liệu…
      </span>
    );
  } else if (isError) {
    status = <span className="text-destructive">Không thể tải dữ liệu. Vui lòng thử lại.</span>;
  } else if (rows.length === 0) {
    status = 'Không có dữ liệu phù hợp.';
  }

  return (
    <section className="bg-card space-y-4 rounded-2xl border p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        {search && (
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={search.placeholder}
              aria-label={search.placeholder}
              className="bg-card pl-9"
            />
          </div>
        )}
        {selects?.map((s) => (
          <select
            key={s.param}
            aria-label={s.label}
            value={params.get(s.param) ?? ''}
            onChange={(e) =>
              update({
                [s.param]: e.target.value,
                page: '',
                ...Object.fromEntries((s.clears ?? []).map((k) => [k, ''])),
              })
            }
            className={cn(
              SELECT_CLASS,
              'bg-card max-w-full truncate sm:max-w-[220px]',
              s.className,
            )}
          >
            <option value="">{s.label}</option>
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        ))}
        {extra}
        {addLabel && (
          <Button onClick={onAdd} className="ml-auto h-10">
            <Plus className="size-4" aria-hidden />
            {addLabel}
          </Button>
        )}
      </div>

      {renderMobileRow && (
        <div className="space-y-3 md:hidden">
          {status ? (
            <p role={isError ? 'alert' : 'status'}>{status}</p>
          ) : (
            rows.map((row) => (
              <div key={rowKey(row)} className="rounded-xl border p-4">
                {renderMobileRow(row)}
              </div>
            ))
          )}
        </div>
      )}
      {/* focusable so keyboard users can scroll wide tables sideways (≤1023px) without the page scrolling */}
      <div
        role="region"
        aria-label={`Bảng ${unit}`}
        tabIndex={0}
        className={cn(
          'focus-visible:ring-ring overflow-x-auto rounded-lg focus-visible:ring-2 focus-visible:outline-none',
          renderMobileRow && 'hidden md:block',
        )}
      >
        <table
          className="w-full min-w-[720px] table-fixed text-sm"
          aria-busy={isLoading || undefined}
        >
          <thead className="bg-secondary text-secondary-foreground">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.header}
                  scope="col"
                  className={cn(
                    'px-4 py-3 text-left text-[11.5px] font-bold tracking-wide uppercase',
                    c.className,
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {status ? (
              <tr className="border-t">
                <td
                  colSpan={columns.length}
                  role={isError ? 'alert' : undefined}
                  className="text-muted-foreground px-4 py-10 text-center"
                >
                  {status}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={rowKey(row)} className="hover:bg-muted/50 border-t transition-colors">
                  {columns.map((c) => (
                    <td key={c.header} className={cn('px-4 py-3 align-middle', c.className)}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground">
          {total === 0
            ? `Không có ${unit}`
            : `Hiển thị ${from.toLocaleString('vi-VN')}–${to.toLocaleString('vi-VN')} trên ${total.toLocaleString('vi-VN')} ${unit}`}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Số dòng mỗi trang"
            value={pageSize}
            onChange={(e) => update({ pageSize: e.target.value, page: '' })}
            className={cn(SELECT_CLASS, 'bg-card mr-2 h-8')}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n} dòng / trang
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label="Trang trước"
            disabled={page <= 1}
            onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : '' })}
          >
            <ChevronLeft className="size-4" />
          </Button>
          {pages.map((n) => (
            <Button
              key={n}
              variant={n === page ? 'default' : 'ghost'}
              size="icon"
              className="size-8"
              aria-current={n === page ? 'page' : undefined}
              onClick={() => update({ page: n > 1 ? String(n) : '' })}
            >
              {n}
            </Button>
          ))}
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label="Trang sau"
            disabled={page >= totalPages}
            onClick={() => update({ page: String(page + 1) })}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}
