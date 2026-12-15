import { Info, Minus, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { HoldTimerCard } from '@/components/booking/HoldTimerCard';
import { TWO_COLUMN } from '@/components/booking/layout';
import { Button } from '@/components/ui/button';
import { useBooking } from '@/contexts/booking-context';
import type { CatalogCombo, ComboCategory } from '@/data/catalog.mock';
import { useConcessionsQuery } from '@/hooks/use-booking';
import { useShowtimeDetailQuery } from '@/hooks/use-catalog';
import type { ApiConcessionItem } from '@/lib/booking-api';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';

const TABS: { id: 'all' | ComboCategory; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'solo', label: 'Một người' },
  { id: 'doi', label: 'Hai người' },
  { id: 'nhom', label: 'Nhóm bạn' },
];

function inferComboCategory(item: ApiConcessionItem): ComboCategory {
  const haystack = `${item.name} ${item.description ?? ''}`.toLowerCase();
  if (/nhóm|party|friends|family|gia đình|4 nước/.test(haystack)) return 'nhom';
  if (/đôi|couple|duo|2 nước|2 pepsi|2 cola/.test(haystack)) return 'doi';
  return 'solo';
}

function toCatalogCombo(item: ApiConcessionItem): CatalogCombo {
  return {
    id: item.id,
    name: item.name,
    description: item.description ?? '',
    priceVnd: item.priceVnd,
    imageUrl: item.imageUrl ?? '',
    category: inferComboCategory(item),
  };
}

function PopcornIcon({ height }: { height: number }) {
  return (
    <svg
      width={(height * 24) / 28}
      height={height}
      viewBox="0 0 24 28"
      aria-hidden
      className="text-brand"
    >
      <g fill="#FFF4CC" stroke="#E0A93B" strokeWidth="0.8">
        <circle cx="6" cy="8" r="3" />
        <circle cx="18" cy="8" r="3" />
        <circle cx="10" cy="5.5" r="3.2" />
        <circle cx="14.5" cy="6" r="3.2" />
        <circle cx="12" cy="8.5" r="2.6" />
      </g>
      <path d="M3 10h18l-2.5 17h-13z" fill="white" />
      <path
        d="M3 10h3.6l1.5 17H5.5zM10.2 10h3.6l-.5 17h-2.6zM17.4 10H21l-2.5 17h-2.6z"
        fill="currentColor"
      />
      <path
        d="M3 10h18l-2.5 17h-13z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <rect x="2" y="9" width="20" height="2" rx="1" fill="currentColor" />
    </svg>
  );
}

function CupIcon({ height }: { height: number }) {
  return (
    <svg
      width={(height * 24) / 28}
      height={height}
      viewBox="0 0 24 28"
      aria-hidden
      className="text-brand"
    >
      <path d="M16 1l-2.5 5" stroke="#EF8FA0" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M5 8h14l-2 19H7z"
        fill="white"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path d="M5.85 14h12.3l-.55 5.5H6.4z" fill="#BFE3F5" />
      <rect x="3.5" y="5.5" width="17" height="3" rx="1.5" fill="currentColor" />
    </svg>
  );
}

const SIZE_LEGEND = [
  {
    kind: 'Bắp',
    Icon: PopcornIcon,
    items: [
      { size: 'M', note: '85g', h: 26 },
      { size: 'L', note: '120g', h: 36 },
    ],
  },
  {
    kind: 'Nước',
    Icon: CupIcon,
    items: [
      { size: 'M', note: '500ml', h: 26 },
      { size: 'L', note: '700ml', h: 36 },
    ],
  },
];

const QTY_BUTTON =
  'flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-30';

function ComboThumbnail({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-purple-50 md:h-[80px] md:w-[130px]">
        <PopcornIcon height={44} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-14 w-20 shrink-0 object-contain md:h-[80px] md:w-[130px]"
      draggable={false}
    />
  );
}

export interface ComboSelectionViewProps {
  combos: CatalogCombo[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  quantities: Record<string, number>;
  holdExpiresAt: string;
  onChangeQuantity: (combo: CatalogCombo, quantity: number) => void;
  onConfirm: () => void;
  onSkip: () => void;
}

export function ComboSelectionView({
  combos,
  isLoading,
  isError,
  onRetry,
  quantities,
  holdExpiresAt,
  onChangeQuantity,
  onConfirm,
  onSkip,
}: ComboSelectionViewProps) {
  const [activeTab, setActiveTab] = useState<'all' | ComboCategory>('all');
  const visible = activeTab === 'all' ? combos : combos.filter((c) => c.category === activeTab);
  const selected = combos.filter((c) => (quantities[c.id] ?? 0) > 0);
  const total = selected.reduce((sum, c) => sum + c.priceVnd * (quantities[c.id] ?? 0), 0);

  return (
    <div className={TWO_COLUMN}>
      <div className="min-w-0 flex-1">
        <h1 className="sr-only">Chọn bắp nước</h1>

        <div className="border-brand mb-4 flex flex-wrap items-center gap-3 rounded-lg border-l-4 bg-white px-3 py-3 text-sm shadow-sm md:px-4">
          <Info className="text-brand h-[18px] w-[18px] shrink-0" aria-hidden />
          <p className="text-brand font-semibold">Bắp nước là tùy chọn</p>
          <div className="flex w-full shrink-0 items-end justify-around gap-4 sm:ml-auto sm:w-auto md:gap-6">
            {SIZE_LEGEND.map(({ kind, items, Icon }, gi) => (
              <div
                key={kind}
                className={cn(
                  'flex items-end gap-2 md:gap-3',
                  gi > 0 && 'border-l border-gray-200 pl-4 md:pl-6',
                )}
              >
                <span className="self-center text-xs font-medium text-gray-500">{kind}</span>
                {items.map(({ size, note, h }) => (
                  <div key={size} className="flex flex-col items-center">
                    <Icon height={h} />
                    <span className="mt-1 text-[11px] whitespace-nowrap text-gray-600">
                      <b className="text-gray-900">{size}</b> {note}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="mb-4 flex border-b border-gray-200" role="group" aria-label="Lọc combo">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex-1 px-2 py-2.5 text-sm font-medium whitespace-nowrap transition-colors md:flex-none md:px-5',
                activeTab === tab.id
                  ? '-mb-px border-b-2 border-purple-600 text-purple-700'
                  : 'text-gray-500 hover:text-gray-700',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Đang tải danh sách combo">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-lg bg-white shadow-sm" />
            ))}
          </div>
        ) : isError ? (
          <div role="alert" className="space-y-3 rounded-lg bg-white p-6 text-center shadow-sm">
            <p className="text-sm font-medium text-red-700">Không tải được danh sách bắp nước.</p>
            {onRetry && (
              <Button variant="outline" onClick={onRetry}>
                Thử lại
              </Button>
            )}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-lg bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
            Không có combo nào trong nhóm này.
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {visible.map((combo) => {
              const qty = quantities[combo.id] ?? 0;
              return (
                <li
                  key={combo.id}
                  className={cn(
                    'flex flex-wrap items-center gap-3 rounded-lg border-2 bg-white px-3 py-3 transition-colors md:flex-nowrap md:gap-4 md:px-4',
                    qty > 0 ? 'border-purple-500' : 'border-transparent shadow-sm',
                  )}
                >
                  <ComboThumbnail src={combo.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-gray-900">{combo.name}</p>
                    <p className="mt-0.5 text-sm text-gray-500">{combo.description}</p>
                  </div>
                  {/* Phones: price + quantity on their own line; md+ back on one line */}
                  <div className="flex w-full items-center justify-between md:contents">
                    <p className="shrink-0 font-bold text-gray-900 md:w-28 md:text-right">
                      {formatVnd(combo.priceVnd)}
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeQuantity(combo, qty - 1)}
                        disabled={qty === 0}
                        aria-label={`Bớt 1 ${combo.name}`}
                        className={QTY_BUTTON}
                      >
                        <Minus className="h-4 w-4" aria-hidden />
                      </button>
                      <span
                        className="w-6 text-center text-sm font-semibold tabular-nums"
                        aria-label={`Số lượng ${combo.name}: ${qty}`}
                      >
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onChangeQuantity(combo, qty + 1)}
                        aria-label={`Thêm 1 ${combo.name}`}
                        className={QTY_BUTTON}
                      >
                        <Plus className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-4 lg:sticky lg:top-24 lg:w-80 lg:shrink-0">
        <div className="rounded-xl bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-900">Tạm tính bắp nước</h2>

          {selected.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">Chưa chọn món nào</p>
          ) : (
            <ul className="mb-1 flex flex-col gap-3 border-b border-gray-100 pb-3">
              {selected.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900">{c.name}</p>
                    <p className="mt-0.5 text-xs text-gray-500">{c.description}</p>
                  </div>
                  <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
                    <span className="text-sm text-gray-500">× {quantities[c.id]}</span>
                    <span className="w-20 text-right text-sm font-medium text-gray-900">
                      {formatVnd(c.priceVnd * (quantities[c.id] ?? 0))}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeQuantity(c, 0)}
                      aria-label={`Xóa ${c.name}`}
                      className="ml-0.5 text-gray-500 transition-colors hover:text-red-600"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 mb-5" aria-live="polite">
            <p className="text-sm text-gray-500">Tạm tính</p>
            <p className="mt-0.5 text-2xl font-extrabold text-gray-900">{formatVnd(total)}</p>
          </div>

          <button
            type="button"
            onClick={onConfirm}
            className="bg-brand hover:bg-brand-dark flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold text-white transition-colors"
          >
            Xác nhận thông tin <span aria-hidden>→</span>
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="mt-2 w-full text-sm text-gray-500 underline transition-colors hover:text-gray-700"
          >
            Bỏ qua chọn bắp nước
          </button>
        </div>

        <HoldTimerCard expiresAt={holdExpiresAt} />
      </div>
    </div>
  );
}

export function Component() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();
  const showtimeQuery = useShowtimeDetailQuery(showtimeId);
  const concessionsQuery = useConcessionsQuery(showtimeQuery.data?.cinemaId);

  const combos = (concessionsQuery.data ?? [])
    .filter((item) => item.isActive !== false)
    .map(toCatalogCombo);

  const quantities = Object.fromEntries(
    Object.values(state.selectedCombos).map((c) => [c.comboId, c.quantity]),
  );

  function setQuantity(combo: CatalogCombo, quantity: number) {
    dispatch({
      type: 'SET_COMBO_QUANTITY',
      combo: { comboId: combo.id, name: combo.name, unitPrice: combo.priceVnd, quantity },
    });
  }

  return (
    <ComboSelectionView
      combos={combos}
      isLoading={concessionsQuery.isLoading}
      isError={concessionsQuery.isError}
      onRetry={() => void concessionsQuery.refetch()}
      quantities={quantities}
      // BookingLayout redirects to seats when there is no hold, so it is set here
      holdExpiresAt={state.holdExpiresAt ?? ''}
      onChangeQuantity={setQuantity}
      onConfirm={() => navigate('../checkout')}
      onSkip={() => {
        for (const c of Object.values(state.selectedCombos)) {
          dispatch({
            type: 'SET_COMBO_QUANTITY',
            combo: { comboId: c.comboId, name: c.name, unitPrice: c.unitPrice, quantity: 0 },
          });
        }
        navigate('../checkout');
      }}
    />
  );
}
