import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  CreatePricingRuleRequestSchema,
  DAY_TYPES,
  SCREEN_FORMATS,
  SEAT_TYPES,
  TIME_SLOTS,
  type CreatePricingRuleRequest,
  type DayType,
  type PricingRule,
  type ScreenFormat,
  type SeatType,
  type TimeSlot,
} from '@ctbs/shared';
import {
  AdminEntityFormDialog,
  type AdminFieldConfig,
} from '@/components/admin/AdminEntityFormDialog';
import {
  AdminTable,
  readTableQuery,
  StatusBadge,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import { useAdminPricingRulesQuery, useCreatePricingRuleMutation } from '@/hooks/use-admin-catalog';
import { useCinemasQuery } from '@/hooks/use-catalog';
import { formatVnd, formatVnDate } from '@/lib/format';
import { vnDateKey } from '@/lib/vn-time';

const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  standard: 'Ghế thường',
  vip: 'Ghế VIP',
  couple: 'Ghế đôi',
};

const DAY_TYPE_LABELS: Record<DayType, string> = {
  weekday: 'Ngày thường',
  weekend: 'Cuối tuần',
  holiday: 'Ngày lễ',
};

const TIME_SLOT_LABELS: Record<TimeSlot, string> = {
  morning: 'Sáng (06:00–11:59)',
  afternoon: 'Chiều (12:00–16:59)',
  evening: 'Tối (17:00–21:59)',
  late_night: 'Đêm (22:00–05:59)',
  all_day: 'Cả ngày',
};

export function Component() {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const cinemaId = params.get('cinemaId') ?? '';
  const formatFilter = params.get('format') ?? '';
  const seatTypeFilter = params.get('seatType') ?? '';

  const [createOpen, setCreateOpen] = useState(false);

  const cinemasQuery = useCinemasQuery();
  const pricingQuery = useAdminPricingRulesQuery(cinemaId || undefined);
  const createMutation = useCreatePricingRuleMutation();

  const cinemas = cinemasQuery.data ?? [];
  const cinemaNameById = useMemo(() => new Map(cinemas.map((c) => [c.id, c.name])), [cinemas]);

  const filtered = useMemo(() => {
    const items = pricingQuery.data ?? [];
    const term = q.trim().toLowerCase();
    return items.filter((rule) => {
      if (formatFilter && rule.format !== formatFilter) return false;
      if (seatTypeFilter && rule.seatType !== seatTypeFilter) return false;
      if (term && !rule.name.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [pricingQuery.data, q, formatFilter, seatTypeFilter]);

  const rows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  const fields: readonly AdminFieldConfig<CreatePricingRuleRequest>[] = useMemo(
    () => [
      {
        name: 'name',
        label: 'Tên quy tắc giá',
        type: 'text',
        required: true,
        placeholder: 'Ví dụ: 2D VIP Tối cuối tuần',
        fullWidth: true,
      },
      {
        name: 'cinemaId',
        label: 'Phạm vi cụm rạp',
        type: 'select',
        options: [
          { label: 'Toàn chuỗi (mặc định)', value: '' },
          ...cinemas.map((c) => ({ label: c.name, value: c.id })),
        ],
      },
      {
        name: 'format',
        label: 'Định dạng chiếu',
        type: 'select',
        required: true,
        options: SCREEN_FORMATS.map((f) => ({ label: f, value: f })),
      },
      {
        name: 'seatType',
        label: 'Loại ghế',
        type: 'select',
        required: true,
        options: SEAT_TYPES.map((s) => ({ label: SEAT_TYPE_LABELS[s], value: s })),
      },
      {
        name: 'dayType',
        label: 'Loại ngày',
        type: 'select',
        required: true,
        options: DAY_TYPES.map((d) => ({ label: DAY_TYPE_LABELS[d], value: d })),
      },
      {
        name: 'timeSlot',
        label: 'Khung giờ',
        type: 'select',
        required: true,
        options: TIME_SLOTS.map((t) => ({ label: TIME_SLOT_LABELS[t], value: t })),
      },
      {
        name: 'priceVnd',
        label: 'Giá vé (VND)',
        type: 'number',
        required: true,
        min: 0,
        step: 1000,
      },
      { name: 'effectiveFrom', label: 'Hiệu lực từ ngày', type: 'date', required: true },
      { name: 'effectiveTo', label: 'Đến ngày (tùy chọn)', type: 'date' },
      {
        name: 'priority',
        label: 'Độ ưu tiên (-100 đến 100)',
        type: 'number',
        min: -100,
        max: 100,
      },
      {
        name: 'isActive',
        label: 'Kích hoạt ngay',
        type: 'checkbox',
        hint: 'Quy tắc đang kích hoạt mới áp dụng khi tính giá vé.',
      },
    ],
    [cinemas],
  );

  const initialValues = useMemo<CreatePricingRuleRequest>(
    () => ({
      name: '',
      cinemaId: cinemaId || null,
      format: '2D' as ScreenFormat,
      seatType: 'standard' as SeatType,
      dayType: 'weekday' as DayType,
      timeSlot: 'all_day' as TimeSlot,
      priceVnd: 90000,
      effectiveFrom: vnDateKey(new Date()),
      effectiveTo: null,
      priority: 10,
      isActive: true,
    }),
    [cinemaId],
  );

  const columns: AdminTableColumn<PricingRule>[] = useMemo(
    () => [
      {
        header: 'Tên quy tắc',
        render: (rule) => (
          <div>
            <p className="font-medium">{rule.name}</p>
            <p className="text-muted-foreground text-xs">
              {rule.cinemaId ? (cinemaNameById.get(rule.cinemaId) ?? rule.cinemaId) : 'Toàn chuỗi'}
            </p>
          </div>
        ),
      },
      { header: 'Định dạng', render: (rule) => rule.format },
      { header: 'Loại ghế', render: (rule) => SEAT_TYPE_LABELS[rule.seatType] },
      {
        header: 'Thời điểm',
        render: (rule) => `${DAY_TYPE_LABELS[rule.dayType]} · ${TIME_SLOT_LABELS[rule.timeSlot]}`,
      },
      {
        header: 'Giá vé',
        render: (rule) => (
          <span className="font-semibold tabular-nums">{formatVnd(rule.priceVnd)}</span>
        ),
      },
      {
        header: 'Hiệu lực',
        render: (rule) =>
          rule.effectiveTo
            ? `${formatVnDate(rule.effectiveFrom)} – ${formatVnDate(rule.effectiveTo)}`
            : `Từ ${formatVnDate(rule.effectiveFrom)}`,
      },
      {
        header: 'Trạng thái',
        render: (rule) => (
          <StatusBadge tone={rule.isActive ? 'green' : 'gray'}>
            {rule.isActive ? 'Áp dụng' : 'Tắt'}
          </StatusBadge>
        ),
      },
    ],
    [cinemaNameById],
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Cấu hình bảng giá vé</h1>

      <AdminTable
        rows={rows}
        rowKey={(rule) => rule.id}
        columns={columns}
        total={filtered.length}
        unit="bảng giá"
        isLoading={pricingQuery.isPending}
        isError={pricingQuery.isError}
        search={{ placeholder: 'Tìm tên quy tắc giá' }}
        selects={[
          {
            label: 'Cụm rạp',
            param: 'cinemaId',
            options: cinemas.map((c) => ({ label: c.name, value: c.id })),
          },
          {
            label: 'Định dạng',
            param: 'format',
            options: SCREEN_FORMATS.map((f) => ({ label: f, value: f })),
          },
          {
            label: 'Loại ghế',
            param: 'seatType',
            options: SEAT_TYPES.map((s) => ({ label: SEAT_TYPE_LABELS[s], value: s })),
          },
        ]}
        addLabel="Thêm bảng giá"
        onAdd={() => setCreateOpen(true)}
      />

      <AdminEntityFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm quy tắc giá vé"
        submitLabel="Tạo bảng giá"
        schema={CreatePricingRuleRequestSchema}
        fields={fields}
        initialValues={initialValues}
        transformValues={(raw) => ({
          ...raw,
          cinemaId: raw.cinemaId ? raw.cinemaId : null,
          effectiveTo: raw.effectiveTo ? raw.effectiveTo : null,
          priceVnd:
            typeof raw.priceVnd === 'number' && !Number.isNaN(raw.priceVnd)
              ? raw.priceVnd
              : (-1 as number),
          priority:
            typeof raw.priority === 'number' && !Number.isNaN(raw.priority) ? raw.priority : 0,
        })}
        mutateAsync={(values) => createMutation.mutateAsync(values)}
      />
    </div>
  );
}
