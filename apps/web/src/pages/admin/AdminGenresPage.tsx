import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CreateGenreRequestSchema, type CreateGenreRequest, type Genre } from '@ctbs/shared';
import {
  AdminEntityFormDialog,
  type AdminFieldConfig,
} from '@/components/admin/AdminEntityFormDialog';
import { AdminTable, readTableQuery, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useAdminGenresQuery, useCreateGenreMutation } from '@/hooks/use-admin-catalog';
import { toSlug } from '@/lib/admin-catalog-api';

const columns: AdminTableColumn<Genre>[] = [
  {
    header: 'Tên thể loại',
    className: 'w-1/2',
    render: (genre) => <span className="font-medium">{genre.name}</span>,
  },
  {
    header: 'Slug',
    className: 'w-1/2',
    render: (genre) => <span className="font-mono text-xs">{genre.slug}</span>,
  },
];

const GENRE_FIELDS: readonly AdminFieldConfig<CreateGenreRequest>[] = [
  {
    name: 'name',
    label: 'Tên thể loại',
    type: 'text',
    required: true,
    placeholder: 'Ví dụ: Hành động',
    fullWidth: true,
  },
  {
    name: 'slug',
    label: 'Slug (URL)',
    type: 'text',
    required: true,
    placeholder: 'hanh-dong',
    hint: 'Chỉ gồm chữ thường không dấu, số và dấu gạch ngang.',
    fullWidth: true,
  },
];

const INITIAL_GENRE: CreateGenreRequest = { name: '', slug: '' };

export function Component() {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const [createOpen, setCreateOpen] = useState(false);

  const genresQuery = useAdminGenresQuery();
  const createMutation = useCreateGenreMutation();

  const filtered = useMemo(() => {
    const items = genresQuery.data ?? [];
    const term = q.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (g) => g.name.toLowerCase().includes(term) || g.slug.toLowerCase().includes(term),
    );
  }, [genresQuery.data, q]);

  const rows = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page, pageSize],
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Quản lý thể loại phim</h1>

      <AdminTable
        rows={rows}
        rowKey={(genre) => genre.id}
        columns={columns}
        total={filtered.length}
        unit="thể loại"
        isLoading={genresQuery.isPending}
        isError={genresQuery.isError}
        search={{ placeholder: 'Tìm tên hoặc slug thể loại' }}
        addLabel="Thêm thể loại"
        onAdd={() => setCreateOpen(true)}
      />

      <AdminEntityFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm thể loại mới"
        submitLabel="Tạo thể loại"
        schema={CreateGenreRequestSchema}
        fields={GENRE_FIELDS}
        initialValues={INITIAL_GENRE}
        onValuesChange={(next, changed, prev) => {
          if (changed === 'name' && (!prev.slug || prev.slug === toSlug(prev.name))) {
            return { ...next, slug: toSlug(next.name) };
          }
          return next;
        }}
        mutateAsync={(values) => createMutation.mutateAsync(values)}
      />
    </div>
  );
}
