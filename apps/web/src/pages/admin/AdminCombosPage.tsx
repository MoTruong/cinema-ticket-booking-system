import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  CreateConcessionItemRequestSchema,
  type ConcessionItem,
  type CreateConcessionItemRequest,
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
import { useAdminConcessionsQuery, useCreateConcessionMutation } from '@/hooks/use-admin-catalog';
import { useCinemasQuery } from '@/hooks/use-catalog';
import { formatVnd } from '@/lib/format';

export function Component() {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const cinemaId = params.get('cinemaId') ?? '';
  const [createOpen, setCreateOpen] = useState(false);

  const cinemasQuery = useCinemasQuery();
  const concessionsQuery = useAdminConcessionsQuery(cinemaId || undefined);
  const createMutation = useCreateConcessionMutation();

  const cinemas = cinemasQuery.data ?? [];
  const cinemaNameById = useMemo(() => new Map(cinemas.map((c) => [c.id, c.name])), [cinemas]);

  const filtered = useMemo(() => {
    const items = concessionsQuery.data ?? [];
    const term = q.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        (c.description?.toLowerCase().includes(term) ?? false),
    );
  }, [concessionsQuery.data, q]);

  const rows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  const fields: readonly AdminFieldConfig<CreateConcessionItemRequest>[] = useMemo(
    () => [
      {
        name: 'name',
        label: 'Tên combo',
        type: 'text',
        required: true,
        placeholder: 'Ví dụ: Combo Bắp Lớn + 2 Pepsi',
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
        name: 'priceVnd',
        label: 'Giá bán (VND)',
        type: 'number',
        required: true,
        min: 0,
        step: 1000,
      },
      {
        name: 'imageUrl',
        label: 'URL hình ảnh (tùy chọn)',
        type: 'url',
        placeholder: 'https://...',
        fullWidth: true,
      },
      {
        name: 'description',
        label: 'Mô tả',
        type: 'textarea',
        rows: 2,
        placeholder: 'Chi tiết thành phần combo',
        fullWidth: true,
      },
      {
        name: 'isActive',
        label: 'Đang mở bán',
        type: 'checkbox',
        hint: 'Chỉ combo đang mở bán mới hiển thị cho khách ở bước chọn combo.',
        fullWidth: true,
      },
    ],
    [cinemas],
  );

  const initialValues = useMemo<CreateConcessionItemRequest>(
    () => ({
      cinemaId: cinemaId || null,
      name: '',
      description: '',
      imageUrl: '',
      priceVnd: 95000,
      isActive: true,
    }),
    [cinemaId],
  );

  const columns: AdminTableColumn<ConcessionItem>[] = useMemo(
    () => [
      {
        header: 'Tên combo',
        render: (item) => (
          <div>
            <p className="font-medium">{item.name}</p>
            {item.description && (
              <p className="text-muted-foreground text-xs">{item.description}</p>
            )}
          </div>
        ),
      },
      {
        header: 'Phạm vi',
        render: (item) =>
          item.cinemaId ? (cinemaNameById.get(item.cinemaId) ?? item.cinemaId) : 'Toàn chuỗi',
      },
      {
        header: 'Giá bán',
        render: (item) => (
          <span className="font-semibold tabular-nums">{formatVnd(item.priceVnd)}</span>
        ),
      },
      {
        header: 'Trạng thái',
        render: (item) => (
          <StatusBadge tone={item.isActive ? 'green' : 'gray'}>
            {item.isActive ? 'Đang bán' : 'Ngừng bán'}
          </StatusBadge>
        ),
      },
    ],
    [cinemaNameById],
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Quản lý combo bắp nước</h1>

      <AdminTable
        rows={rows}
        rowKey={(item) => item.id}
        columns={columns}
        total={filtered.length}
        unit="combo"
        isLoading={concessionsQuery.isPending}
        isError={concessionsQuery.isError}
        search={{ placeholder: 'Tìm tên hoặc mô tả combo' }}
        selects={[
          {
            label: 'Cụm rạp',
            param: 'cinemaId',
            options: cinemas.map((c) => ({ label: c.name, value: c.id })),
          },
        ]}
        addLabel="Thêm combo"
        onAdd={() => setCreateOpen(true)}
      />

      <AdminEntityFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm combo bắp nước"
        submitLabel="Tạo combo"
        schema={CreateConcessionItemRequestSchema}
        fields={fields}
        initialValues={initialValues}
        transformValues={(raw) => ({
          ...raw,
          cinemaId: raw.cinemaId ? raw.cinemaId : null,
          description: raw.description?.trim() ? raw.description.trim() : null,
          imageUrl: raw.imageUrl?.trim() ? raw.imageUrl.trim() : null,
          priceVnd:
            typeof raw.priceVnd === 'number' && !Number.isNaN(raw.priceVnd)
              ? raw.priceVnd
              : (-1 as number),
        })}
        mutateAsync={(values) => createMutation.mutateAsync(values)}
      />
    </div>
  );
}
