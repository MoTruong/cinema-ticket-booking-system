import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Cinema, CreateCinemaRequest, PaginatedCinemasResponse } from '@ctbs/shared';
import {
  AdminTable,
  readTableQuery,
  SELECT_CLASS,
  StatusBadge,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError, SubmitButton, TextField } from '@/components/ui/form-field';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { applyApiFormErrors, getApiErrorMessage } from '@/lib/form-errors';
import { formatVnDate } from '@/lib/format';
import { slugify } from '@/lib/seat-layout';
import { cn } from '@/lib/utils';
import { Link, useSearchParams } from 'react-router';

const columns: AdminTableColumn<Cinema>[] = [
  { header: 'Cụm rạp', render: (cinema) => cinema.name },
  { header: 'Địa chỉ', render: (cinema) => cinema.address },
  { header: 'Tỉnh/Thành phố', render: (cinema) => cinema.city },
  {
    header: 'Trạng thái',
    render: (cinema) => (
      <StatusBadge tone={cinema.isActive ? 'green' : 'amber'}>
        {cinema.isActive ? 'Hoạt động' : 'Tạm đóng'}
      </StatusBadge>
    ),
  },
  { header: 'Ngày tạo', render: (cinema) => formatVnDate(cinema.createdAt) },
  {
    header: 'Thao tác',
    render: (cinema) => (
      <Link
        to={`/admin/cinemas/${cinema.id}/rooms`}
        className="text-primary text-sm font-semibold whitespace-nowrap hover:underline"
      >
        Phòng & sơ đồ ghế
      </Link>
    ),
  },
];

// shortcut: provinces/wards come from a public API (2025 units) and the ward is folded into
// address because cinemas has no ward column; add one if reports ever filter by ward.
const PROVINCES_API = 'https://provinces.open-api.vn/api/v2';

interface AdminUnit {
  code: number;
  name: string;
}

async function fetchUnits<T>(path: string): Promise<T> {
  const res = await fetch(`${PROVINCES_API}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** "Thành phố Hồ Chí Minh" -> "TP. Hồ Chí Minh", "Tỉnh An Giang" -> "An Giang", as seeded cinemas store city. */
export const shortProvinceName = (name: string) =>
  name.replace(/^Thành phố /, 'TP. ').replace(/^Tỉnh /, '');

const SELECT_FIELD_CLASS = cn(
  SELECT_CLASS,
  'w-full disabled:cursor-not-allowed disabled:opacity-50',
);

const cinemaFormSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên cụm rạp').max(150, 'Tối đa 150 ký tự'),
  slug: z
    .string()
    .trim()
    .max(160, 'Tối đa 160 ký tự')
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Chữ thường không dấu, số và dấu gạch ngang'),
  provinceCode: z.string().min(1, 'Vui lòng chọn tỉnh/thành'),
  ward: z.string().min(1, 'Vui lòng chọn phường/xã'),
  address: z.string().trim().min(1, 'Vui lòng nhập số nhà, tên đường').max(200, 'Tối đa 200 ký tự'),
  phone: z
    .string()
    .trim()
    .regex(/^([+0-9\s-]{8,20})?$/, '8–20 ký tự gồm số, dấu cách, + hoặc -'),
});
type CinemaFormValues = z.infer<typeof cinemaFormSchema>;

const EMPTY_FORM: CinemaFormValues = {
  name: '',
  slug: '',
  address: '',
  provinceCode: '',
  ward: '',
  phone: '',
};

function CreateCinemaDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { register, handleSubmit, watch, setValue, setError, reset, formState } =
    useForm<CinemaFormValues>({
      resolver: zodResolver(cinemaFormSchema),
      defaultValues: EMPTY_FORM,
    });
  const { errors, dirtyFields } = formState;
  const provinceCode = watch('provinceCode');
  const [formError, setFormError] = useState('');

  const provinces = useQuery({
    queryKey: ['vn-provinces'],
    queryFn: () => fetchUnits<AdminUnit[]>('/p/'),
    staleTime: Infinity,
    enabled: open,
  });
  const wards = useQuery({
    queryKey: ['vn-wards', provinceCode],
    queryFn: async () =>
      (await fetchUnits<{ wards: AdminUnit[] }>(`/p/${provinceCode}?depth=2`)).wards.sort(
        (a, b) => a.name.localeCompare(b.name, 'vi'),
      ),
    staleTime: Infinity,
    enabled: open && provinceCode !== '',
  });
  const province = provinces.data?.find((p) => String(p.code) === provinceCode);

  const create = useMutation({
    mutationFn: (body: CreateCinemaRequest) => apiClient.post<Cinema>('/cinemas', body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'cinemas'] });
      void queryClient.invalidateQueries({ queryKey: ['cinemas'] });
    },
  });

  function close() {
    reset(EMPTY_FORM);
    setFormError('');
    onClose();
  }

  const submit = handleSubmit(async (values) => {
    setFormError('');
    try {
      await create.mutateAsync({
        name: values.name,
        slug: values.slug,
        address: `${values.address}, ${values.ward}`,
        city: shortProvinceName(province?.name ?? ''),
        phone: values.phone || null,
        isActive: true,
      });
      close();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'CINEMA_SLUG_CONFLICT') {
        setError('slug', { type: 'server', message: 'Slug này đã được cụm rạp khác sử dụng.' });
      } else if (err instanceof ApiClientError && err.code === 'VALIDATION_ERROR') {
        applyApiFormErrors(err, setError, ['name', 'slug', 'phone']);
        setFormError('Thông tin chưa hợp lệ, vui lòng kiểm tra lại.');
      } else {
        setFormError(getApiErrorMessage(err));
      }
    }
  });

  return (
    <Dialog open={open} onClose={close} title="Thêm cụm rạp" className="max-w-lg">
      <form noValidate onSubmit={(e) => void submit(e)} className="space-y-4">
        <FormError>{formError}</FormError>
        <TextField
          label="Tên cụm rạp"
          required
          maxLength={150}
          error={errors.name?.message}
          {...register('name', {
            // slug follows the name until the user edits it by hand
            onChange: (e) => {
              if (!dirtyFields.slug) setValue('slug', slugify(e.target.value));
            },
          })}
        />
        <TextField
          label="Slug (đường dẫn)"
          required
          maxLength={160}
          hint="Tự tạo từ tên, ví dụ aura-ben-thanh."
          error={errors.slug?.message}
          {...register('slug')}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="cinema-province" className="text-sm font-medium">
              Tỉnh/Thành phố <span className="text-destructive">*</span>
            </label>
            <select
              id="cinema-province"
              required
              disabled={!provinces.data}
              aria-invalid={errors.provinceCode ? true : undefined}
              className={SELECT_FIELD_CLASS}
              {...register('provinceCode', { onChange: () => setValue('ward', '') })}
            >
              <option value="" disabled>
                {provinces.isError
                  ? 'Không tải được danh sách'
                  : provinces.data
                    ? 'Chọn tỉnh/thành'
                    : 'Đang tải…'}
              </option>
              {provinces.data?.map((p) => (
                <option key={p.code} value={p.code}>
                  {shortProvinceName(p.name)}
                </option>
              ))}
            </select>
            {errors.provinceCode && (
              <p className="text-destructive text-xs font-medium">{errors.provinceCode.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cinema-ward" className="text-sm font-medium">
              Phường/Xã <span className="text-destructive">*</span>
            </label>
            <select
              id="cinema-ward"
              required
              disabled={!wards.data}
              aria-invalid={errors.ward ? true : undefined}
              className={SELECT_FIELD_CLASS}
              {...register('ward')}
            >
              <option value="" disabled>
                {!provinceCode
                  ? 'Chọn tỉnh/thành trước'
                  : wards.isError
                    ? 'Không tải được danh sách'
                    : wards.data
                      ? 'Chọn phường/xã'
                      : 'Đang tải…'}
              </option>
              {wards.data?.map((w) => (
                <option key={w.code} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>
            {errors.ward && (
              <p className="text-destructive text-xs font-medium">{errors.ward.message}</p>
            )}
          </div>
        </div>
        <TextField
          label="Số nhà, tên đường"
          required
          maxLength={200}
          error={errors.address?.message}
          {...register('address')}
        />
        <TextField
          label="Số điện thoại"
          type="tel"
          error={errors.phone?.message}
          {...register('phone')}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={close}>
            Hủy
          </Button>
          <SubmitButton isPending={formState.isSubmitting}>Tạo cụm rạp</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

export function Component() {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const active = params.get('isActive');
  const isActive = active === 'true' || active === 'false' ? active : '';
  const [createOpen, setCreateOpen] = useState(false);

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
        addLabel="Thêm cụm rạp"
        onAdd={() => setCreateOpen(true)}
      />
      <CreateCinemaDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}
