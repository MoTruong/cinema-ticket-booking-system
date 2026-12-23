import { useQuery } from '@tanstack/react-query';
import type { Cinema, PaginatedCinemasResponse } from '@ctbs/shared';
import {
  AdminTable,
  readTableQuery,
  StatusBadge,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import { apiClient } from '@/lib/api-client';
import { formatVnDate } from '@/lib/format';
import { useSearchParams } from 'react-router';

const columns: AdminTableColumn<Cinema>[] = [
  { header: 'Cụm rạp', render: (cinema) => cinema.name },
  { header: 'Địa chỉ', render: (cinema) => cinema.address },
  { header: 'Thành phố', render: (cinema) => cinema.city },
  {
    header: 'Trạng thái',
    render: (cinema) => (
      <StatusBadge tone={cinema.isActive ? 'green' : 'amber'}>
        {cinema.isActive ? 'Hoạt động' : 'Tạm đóng'}
      </StatusBadge>
    ),
  },
  { header: 'Ngày tạo', render: (cinema) => formatVnDate(cinema.createdAt) },
];

export function Component() {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const active = params.get('isActive');
  const isActive = active === 'true' || active === 'false' ? active : '';

  const cinemas = useQuery({
    queryKey: ['admin', 'cinemas', q, isActive, page, pageSize],
    queryFn: () => {
      const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (q) query.set('q', q);
      if (isActive) query.set('isActive', isActive);
      return apiClient.get<PaginatedCinemasResponse>(`/cinemas?${query}`);
    },
  });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Quản lý cụm rạp</h1>
      <AdminTable
        rows={cinemas.data?.data ?? []}
        rowKey={(cinema) => cinema.id}
        columns={columns}
        total={cinemas.data?.pagination.totalItems ?? 0}
        unit="cụm rạp"
        isLoading={cinemas.isPending}
        isError={cinemas.isError}
        search={{ placeholder: 'Tìm tên hoặc địa chỉ' }}
        selects={[
          {
            label: 'Trạng thái',
            param: 'isActive',
            options: [
              { label: 'Hoạt động', value: 'true' },
              { label: 'Tạm đóng', value: 'false' },
            ],
          },
        ]}
      />
    </div>
  );
}
