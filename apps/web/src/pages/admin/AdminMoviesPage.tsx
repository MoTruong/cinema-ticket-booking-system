import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  AGE_RATINGS,
  CreateMovieRequestSchema,
  MOVIE_STATUSES,
  UpdateMovieRequestSchema,
  type CreateMovieRequest,
  type Movie,
  type MovieStatus,
  type UpdateMovieRequest,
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
  type StatusTone,
} from '@/components/admin/AdminTable';
import { Button } from '@/components/ui/button';
import {
  useAdminGenresQuery,
  useAdminMoviesQuery,
  useCreateMovieMutation,
  useUpdateMovieMutation,
} from '@/hooks/use-admin-catalog';
import { toSlug } from '@/lib/admin-catalog-api';
import { formatVnDate } from '@/lib/format';
import { vnDateKey } from '@/lib/vn-time';

const MOVIE_STATUS_META: Record<MovieStatus, { label: string; tone: StatusTone }> = {
  now_showing: { label: 'Đang chiếu', tone: 'green' },
  coming_soon: { label: 'Sắp chiếu', tone: 'amber' },
  ended: { label: 'Ngừng chiếu', tone: 'gray' },
};

function toNullableTrimmed(val: string | null | undefined): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeMoviePayload<T extends Partial<CreateMovieRequest>>(raw: T): T {
  const durationRaw = raw.durationMinutes as unknown;
  const durationMinutes =
    typeof durationRaw === 'number' && !Number.isNaN(durationRaw) ? durationRaw : undefined;
  return {
    ...raw,
    durationMinutes,
    endDate: toNullableTrimmed(raw.endDate),
    subtitle: toNullableTrimmed(raw.subtitle),
    director: toNullableTrimmed(raw.director),
    castMembers: toNullableTrimmed(raw.castMembers),
    posterUrl: toNullableTrimmed(raw.posterUrl),
    trailerUrl: toNullableTrimmed(raw.trailerUrl),
    synopsis: toNullableTrimmed(raw.synopsis),
  };
}

function movieToFormValues(movie: Movie): CreateMovieRequest {
  return {
    title: movie.title,
    slug: movie.slug,
    synopsis: movie.synopsis ?? '',
    durationMinutes: movie.durationMinutes,
    releaseDate: movie.releaseDate,
    endDate: movie.endDate ?? '',
    ageRating: movie.ageRating,
    language: movie.language,
    subtitle: movie.subtitle ?? '',
    director: movie.director ?? '',
    castMembers: movie.castMembers ?? '',
    posterUrl: movie.posterUrl ?? '',
    trailerUrl: movie.trailerUrl ?? '',
    status: movie.status,
    genreIds: movie.genres.map((g) => g.id),
  };
}

export function Component() {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const rawStatus = params.get('status') ?? '';
  const statusFilter: MovieStatus | '' = (MOVIE_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as MovieStatus)
    : '';

  const [createOpen, setCreateOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);

  const moviesQuery = useAdminMoviesQuery({ q, status: statusFilter, page, pageSize });
  const genresQuery = useAdminGenresQuery();
  const createMutation = useCreateMovieMutation();
  const updateMutation = useUpdateMovieMutation();

  const genreOptions = useMemo(
    () => (genresQuery.data ?? []).map((g) => ({ label: g.name, value: g.id })),
    [genresQuery.data],
  );

  const movieFields: readonly AdminFieldConfig<CreateMovieRequest>[] = useMemo(
    () => [
      {
        name: 'title',
        label: 'Tên phim',
        type: 'text',
        required: true,
        placeholder: 'Ví dụ: Dune 2',
      },
      { name: 'slug', label: 'Slug (URL)', type: 'text', required: true, placeholder: 'dune-2' },
      {
        name: 'durationMinutes',
        label: 'Thời lượng (phút)',
        type: 'number',
        required: true,
        min: 1,
        max: 600,
      },
      {
        name: 'ageRating',
        label: 'Phân loại tuổi',
        type: 'select',
        required: true,
        options: AGE_RATINGS.map((r) => ({ label: r, value: r })),
      },
      { name: 'releaseDate', label: 'Ngày khởi chiếu', type: 'date', required: true },
      { name: 'endDate', label: 'Ngày kết thúc', type: 'date' },
      {
        name: 'status',
        label: 'Trạng thái',
        type: 'select',
        required: true,
        options: MOVIE_STATUSES.map((s) => ({ label: MOVIE_STATUS_META[s].label, value: s })),
      },
      {
        name: 'language',
        label: 'Ngôn ngữ',
        type: 'text',
        required: true,
        placeholder: 'Tiếng Anh',
      },
      { name: 'subtitle', label: 'Phụ đề / Lồng tiếng', type: 'text', placeholder: 'Phụ đề Việt' },
      { name: 'director', label: 'Đạo diễn', type: 'text' },
      { name: 'castMembers', label: 'Diễn viên', type: 'text', fullWidth: true },
      { name: 'posterUrl', label: 'URL Poster', type: 'url', placeholder: 'https://...' },
      { name: 'trailerUrl', label: 'URL Trailer', type: 'url', placeholder: 'https://...' },
      {
        name: 'genreIds',
        label: 'Thể loại',
        type: 'multi-checkbox',
        required: true,
        options: genreOptions,
        fullWidth: true,
      },
      { name: 'synopsis', label: 'Tóm tắt nội dung', type: 'textarea', rows: 3, fullWidth: true },
    ],
    [genreOptions],
  );

  const initialCreateValues = useMemo<CreateMovieRequest>(
    () => ({
      title: '',
      slug: '',
      synopsis: '',
      durationMinutes: 120,
      releaseDate: vnDateKey(new Date()),
      endDate: '',
      ageRating: 'T13',
      language: 'Tiếng Anh',
      subtitle: 'Phụ đề Việt',
      director: '',
      castMembers: '',
      posterUrl: '',
      trailerUrl: '',
      status: 'coming_soon',
      genreIds: genreOptions[0] ? [genreOptions[0].value] : [],
    }),
    [genreOptions],
  );

  const columns: AdminTableColumn<Movie>[] = useMemo(
    () => [
      {
        header: 'Phim',
        className: 'w-[34%]',
        render: (movie) => (
          <div>
            <p className="font-medium">{movie.title}</p>
            <p className="text-muted-foreground text-xs">
              {movie.durationMinutes} phút · {movie.ageRating}
            </p>
          </div>
        ),
      },
      {
        header: 'Thể loại',
        className: 'w-[26%]',
        render: (movie) =>
          movie.genres.length > 0 ? movie.genres.map((g) => g.name).join(', ') : '—',
      },
      {
        header: 'Khởi chiếu',
        className: 'w-[14%]',
        render: (movie) => formatVnDate(movie.releaseDate),
      },
      {
        header: 'Trạng thái',
        className: 'w-[16%]',
        render: (movie) => {
          const meta = MOVIE_STATUS_META[movie.status];
          return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
        },
      },
      {
        header: 'Thao tác',
        className: 'w-[10%]',
        render: (movie) => (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditingMovie(movie)}>
            Sửa
          </Button>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Quản lý phim</h1>

      <AdminTable
        rows={moviesQuery.data?.data ?? []}
        rowKey={(movie) => movie.id}
        columns={columns}
        total={moviesQuery.data?.pagination.totalItems ?? 0}
        unit="phim"
        isLoading={moviesQuery.isPending}
        isError={moviesQuery.isError}
        search={{ placeholder: 'Tìm tên phim' }}
        selects={[
          {
            label: 'Trạng thái',
            param: 'status',
            options: MOVIE_STATUSES.map((s) => ({ label: MOVIE_STATUS_META[s].label, value: s })),
          },
        ]}
        addLabel="Thêm phim"
        onAdd={() => setCreateOpen(true)}
      />

      <AdminEntityFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm phim mới"
        submitLabel="Tạo phim"
        schema={CreateMovieRequestSchema}
        fields={movieFields}
        initialValues={initialCreateValues}
        transformValues={normalizeMoviePayload}
        onValuesChange={(next, changed, prev) => {
          if (changed === 'title' && (!prev.slug || prev.slug === toSlug(prev.title))) {
            return { ...next, slug: toSlug(next.title) };
          }
          return next;
        }}
        mutateAsync={(values) => createMutation.mutateAsync(values)}
      />

      {editingMovie && (
        <AdminEntityFormDialog
          open={Boolean(editingMovie)}
          onClose={() => setEditingMovie(null)}
          title={`Cập nhật phim: ${editingMovie.title}`}
          submitLabel="Lưu thay đổi"
          schema={UpdateMovieRequestSchema as unknown as typeof CreateMovieRequestSchema}
          fields={movieFields}
          initialValues={movieToFormValues(editingMovie)}
          transformValues={normalizeMoviePayload}
          mutateAsync={(values) =>
            updateMutation.mutateAsync({
              movieId: editingMovie.id,
              payload: values as UpdateMovieRequest,
            })
          }
        />
      )}
    </div>
  );
}
