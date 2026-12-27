import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import {
  ScreenFormatSchema,
  type ScreenFormat,
  type ShowtimeDetail,
  type ShowtimeStatus,
} from '@ctbs/shared';
import {
  AdminTable,
  readTableQuery,
  StatusBadge,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError, SubmitButton, TextField } from '@/components/ui/form-field';
import { SCREEN_FORMATS } from '@/data/catalog.mock';
import { useCinemasQuery, useMoviesQuery } from '@/hooks/use-catalog';
import { useOpsContext } from '@/hooks/use-ops';
import {
  useCinemaScreensQuery,
  useCreateShowtimeMutation,
  useOpsShowtimesQuery,
  useUpdateShowtimeStatusMutation,
} from '@/hooks/use-showtime-ops';
import { ApiClientError } from '@/lib/api-client';
import { getApiErrorMessage } from '@/lib/form-errors';
import { formatVnDate, formatVnTime } from '@/lib/format';
import {
  addMinutesToVnDateTime,
  SHOWTIME_STATUS_META,
  SHOWTIME_STATUS_OPTIONS,
  vnDateTimeToIso,
} from '@/lib/showtime-ops-api';
import { vnDateKey } from '@/lib/vn-time';

const SELECT_CLASS =
  'border-input bg-background focus-visible:ring-ring h-10 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60';

const DEFAULT_BUFFER_MINUTES = 15;

function mapShowtimeErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case 'SHOWTIME_OVERLAP':
        return 'Khung giờ này bị trùng với một suất chiếu khác trên cùng phòng chiếu.';
      case 'INVALID_STATUS_TRANSITION':
        return 'Không thể chuyển trạng thái suất chiếu theo bước này.';
      case 'UNSUPPORTED_SCREEN_FORMAT':
        return 'Phòng chiếu đã chọn không hỗ trợ định dạng này.';
      case 'SCREEN_CINEMA_MISMATCH':
        return 'Phòng chiếu không thuộc cụm rạp đã chọn.';
      case 'FORBIDDEN':
        return 'Bạn không có quyền thao tác suất chiếu ngoài cụm rạp được phân công.';
      default:
        return err.message || 'Đã xảy ra lỗi, vui lòng thử lại.';
    }
  }
  return getApiErrorMessage(err);
}

const createShowtimeSchema = z
  .object({
    cinemaId: z.string().min(1, 'Vui lòng chọn cụm rạp.'),
    movieId: z.string().min(1, 'Vui lòng chọn phim.'),
    screenId: z.string().min(1, 'Vui lòng chọn phòng chiếu.'),
    format: ScreenFormatSchema,
    startDate: z.string().min(1, 'Vui lòng chọn ngày bắt đầu.'),
    startTime: z.string().min(1, 'Vui lòng chọn giờ bắt đầu.'),
    endDate: z.string().min(1, 'Vui lòng chọn ngày kết thúc.'),
    endTime: z.string().min(1, 'Vui lòng chọn giờ kết thúc.'),
  })
  .refine(
    (v) =>
      Date.parse(vnDateTimeToIso(v.endDate, v.endTime)) >
      Date.parse(vnDateTimeToIso(v.startDate, v.startTime)),
    { message: 'Giờ kết thúc phải sau giờ bắt đầu.', path: ['endTime'] },
  );
type CreateShowtimeValues = z.infer<typeof createShowtimeSchema>;

interface CreateShowtimeDialogProps {
  open: boolean;
  onClose: () => void;
  isAdmin: boolean;
  lockedCinemaId: string | null;
}

function CreateShowtimeDialog({
  open,
  onClose,
  isAdmin,
  lockedCinemaId,
}: CreateShowtimeDialogProps) {
  const cinemasQuery = useCinemasQuery();
  const moviesQuery = useMoviesQuery({ limit: 100 });
  const createMutation = useCreateShowtimeMutation();

  const cinemas = cinemasQuery.data ?? [];
  const movies = moviesQuery.data?.items ?? [];

  const { register, handleSubmit, watch, setValue, formState } = useForm<CreateShowtimeValues>({
    resolver: zodResolver(createShowtimeSchema),
    defaultValues: {
      cinemaId: lockedCinemaId ?? '',
      movieId: '',
      screenId: '',
      format: '2D',
      startDate: vnDateKey(new Date()),
      startTime: '19:00',
      endDate: vnDateKey(new Date()),
      endTime: '21:15',
    },
  });
  const { cinemaId, movieId, screenId, format, startDate, startTime } = watch();
  const { errors } = formState;
  const [formError, setFormError] = useState('');

  const effectiveCinemaId = isAdmin ? cinemaId : (lockedCinemaId ?? '');
  const screensQuery = useCinemaScreensQuery(effectiveCinemaId);
  const activeScreens = (screensQuery.data ?? []).filter((s) => s.isActive);
  const selectedScreen = activeScreens.find((s) => s.id === screenId);
  const availableFormats: readonly ScreenFormat[] = selectedScreen?.supportedFormats.length
    ? selectedScreen.supportedFormats
    : SCREEN_FORMATS;

  // Reset cinemaId when dialog opens or lockedCinemaId changes
  useEffect(() => {
    if (!open) return;
    setFormError('');
    if (!isAdmin) {
      setValue('cinemaId', lockedCinemaId ?? '');
    } else if (!cinemaId && cinemas.length > 0) {
      setValue('cinemaId', cinemas[0]!.id);
    }
  }, [open, isAdmin, lockedCinemaId, cinemaId, cinemas, setValue]);

  // Default movie selection when loaded
  useEffect(() => {
    if (open && !movieId && movies.length > 0) {
      setValue('movieId', movies[0]!.id);
    }
  }, [open, movieId, movies, setValue]);

  // Sync screenId when cinema changes
  useEffect(() => {
    if (activeScreens.length === 0) {
      setValue('screenId', '');
      return;
    }
    if (!activeScreens.some((s) => s.id === screenId)) {
      const first = activeScreens[0]!;
      setValue('screenId', first.id);
      if (first.supportedFormats.length > 0) {
        setValue('format', first.supportedFormats[0]!);
      }
    }
  }, [activeScreens, screenId, setValue]);

  // Ensure format is valid for selected screen
  useEffect(() => {
    if (selectedScreen && !selectedScreen.supportedFormats.includes(format)) {
      setValue('format', selectedScreen.supportedFormats[0] ?? '2D');
    }
  }, [selectedScreen, format, setValue]);

  // Auto-calculate endsAt when movie, startDate, or startTime changes
  useEffect(() => {
    const movie = movies.find((m) => m.id === movieId);
    const totalMinutes = (movie?.durationMinutes ?? 120) + DEFAULT_BUFFER_MINUTES;
    const computed = addMinutesToVnDateTime(startDate, startTime, totalMinutes);
    setValue('endDate', computed.endDate);
    setValue('endTime', computed.endTime);
  }, [movieId, startDate, startTime, movies, setValue]);

  const submit = handleSubmit(async (values) => {
    setFormError('');
    try {
      await createMutation.mutateAsync({
        cinemaId: effectiveCinemaId,
        movieId: values.movieId,
        screenId: values.screenId,
        format: values.format,
        startsAt: vnDateTimeToIso(values.startDate, values.startTime),
        endsAt: vnDateTimeToIso(values.endDate, values.endTime),
      });
      onClose();
    } catch (err) {
      setFormError(mapShowtimeErrorMessage(err));
    }
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Tạo suất chiếu nháp"
      description="Chọn phim, phòng chiếu, định dạng và khung giờ (giờ Việt Nam UTC+7)."
      className="max-w-lg"
    >
      <form noValidate onSubmit={(e) => void submit(e)} className="space-y-4">
        <FormError>
          {errors.cinemaId?.message ??
            errors.movieId?.message ??
            errors.screenId?.message ??
            formError}
        </FormError>

        <div className="space-y-1.5">
          <label htmlFor="st-cinema" className="text-sm font-medium">
            Cụm rạp <span className="text-destructive">*</span>
          </label>
          <select
            id="st-cinema"
            className={SELECT_CLASS}
            value={effectiveCinemaId}
            disabled={!isAdmin}
            onChange={(e) => {
              setValue('cinemaId', e.target.value);
              setValue('screenId', '');
            }}
          >
            {cinemas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="st-movie" className="text-sm font-medium">
            Phim <span className="text-destructive">*</span>
          </label>
          <select id="st-movie" className={SELECT_CLASS} {...register('movieId')}>
            {movies.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.durationMinutes} phút)
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="st-screen" className="text-sm font-medium">
              Phòng chiếu <span className="text-destructive">*</span>
            </label>
            <select
              id="st-screen"
              className={SELECT_CLASS}
              value={screenId}
              disabled={screensQuery.isPending || activeScreens.length === 0}
              onChange={(e) => setValue('screenId', e.target.value)}
            >
              {activeScreens.length === 0 ? (
                <option value="">Không có phòng khả dụng</option>
              ) : (
                activeScreens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="st-format" className="text-sm font-medium">
              Định dạng <span className="text-destructive">*</span>
            </label>
            <select id="st-format" className={SELECT_CLASS} {...register('format')}>
              {availableFormats.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Ngày bắt đầu"
            type="date"
            required
            error={errors.startDate?.message}
            {...register('startDate')}
          />
          <TextField
            label="Giờ bắt đầu"
            type="time"
            required
            error={errors.startTime?.message}
            {...register('startTime')}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Ngày kết thúc"
            type="date"
            required
            error={errors.endDate?.message}
            {...register('endDate')}
          />
          <TextField
            label="Giờ kết thúc"
            type="time"
            required
            error={errors.endTime?.message}
            {...register('endTime')}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <SubmitButton isPending={formState.isSubmitting}>Tạo suất nháp</SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

/** Manager & Admin showtime scheduling and status lifecycle management page. */
export function Component() {
  const [params, setParams] = useSearchParams();
  const { role, scope } = useOpsContext();
  const isAdmin = role === 'admin';

  const { page, pageSize } = readTableQuery(params);
  const statusParam = (params.get('status') ?? '') as ShowtimeStatus | '';
  const formatParam = (params.get('format') ?? '') as ScreenFormat | '';
  const dateParam = params.get('date') ?? '';
  const cinemaFilterParam = isAdmin ? (params.get('cinemaId') ?? '') : (scope.cinemaId ?? '');

  const [createOpen, setCreateOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);

  const cinemasQuery = useCinemasQuery();
  const showtimesQuery = useOpsShowtimesQuery(
    {
      cinemaId: cinemaFilterParam || undefined,
      date: dateParam || undefined,
      format: formatParam || undefined,
      status: statusParam || undefined,
      page,
      pageSize,
    },
    isAdmin || Boolean(scope.cinemaId),
  );
  const statusMutation = useUpdateShowtimeStatusMutation();

  async function handleTransition(showtimeId: string, nextStatus: ShowtimeStatus) {
    setActionError('');
    setPendingId(showtimeId);
    try {
      await statusMutation.mutateAsync({ showtimeId, status: nextStatus });
    } catch (err) {
      setActionError(mapShowtimeErrorMessage(err));
    } finally {
      setPendingId(null);
    }
  }

  function updateDateParam(value: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set('date', value);
        else next.delete('date');
        next.delete('page');
        return next;
      },
      { replace: false },
    );
  }

  const columns: AdminTableColumn<ShowtimeDetail>[] = [
    {
      header: 'Phim',
      render: (st) => <span className="font-medium">{st.movieTitle}</span>,
    },
    {
      header: 'Rạp / Phòng',
      render: (st) => (
        <div className="text-sm">
          <div className="font-medium">{st.cinemaName}</div>
          <div className="text-muted-foreground text-xs">{st.screenName}</div>
        </div>
      ),
    },
    {
      header: 'Định dạng',
      render: (st) => st.format,
    },
    {
      header: 'Thời gian chiếu',
      render: (st) => (
        <div className="whitespace-nowrap">
          <div>{formatVnDate(st.startsAt)}</div>
          <div className="text-muted-foreground text-xs">
            {formatVnTime(st.startsAt)} – {formatVnTime(st.endsAt)}
          </div>
        </div>
      ),
    },
    {
      header: 'Trạng thái',
      render: (st) => {
        const meta = SHOWTIME_STATUS_META[st.status];
        return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
      },
    },
    {
      header: 'Thao tác',
      render: (st) => {
        const meta = SHOWTIME_STATUS_META[st.status];
        if (meta.actions.length === 0) {
          return <span className="text-muted-foreground text-xs">—</span>;
        }
        return (
          <div className="flex flex-wrap gap-1.5">
            {meta.actions.map((act) => (
              <Button
                key={act.next}
                type="button"
                size="sm"
                variant={act.variant ?? 'outline'}
                disabled={pendingId === st.id}
                onClick={() => void handleTransition(st.id, act.next)}
              >
                {act.label}
              </Button>
            ))}
          </div>
        );
      },
    },
  ];

  if (!isAdmin && !scope.cinemaId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Quản lý suất chiếu</h1>
        <FormError>Tài khoản Manager chưa được gán cụm rạp. Vui lòng liên hệ Admin.</FormError>
      </div>
    );
  }

  const selects = [
    ...(isAdmin
      ? [
          {
            label: 'Cụm rạp',
            param: 'cinemaId',
            options: (cinemasQuery.data ?? []).map((c) => ({ label: c.name, value: c.id })),
          },
        ]
      : []),
    {
      label: 'Trạng thái',
      param: 'status',
      options: SHOWTIME_STATUS_OPTIONS,
    },
    {
      label: 'Định dạng',
      param: 'format',
      options: SCREEN_FORMATS.map((f) => ({ label: f, value: f })),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Quản lý suất chiếu</h1>
          <p className="text-muted-foreground text-sm">{scope.label}</p>
        </div>
      </div>

      <FormError>{actionError}</FormError>

      <AdminTable
        rows={showtimesQuery.data?.data ?? []}
        rowKey={(st) => st.id}
        columns={columns}
        total={showtimesQuery.data?.pagination.totalItems ?? 0}
        unit="suất chiếu"
        isLoading={showtimesQuery.isPending}
        isError={showtimesQuery.isError}
        selects={selects}
        extra={
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Lọc theo ngày"
              value={dateParam}
              onChange={(e) => updateDateParam(e.target.value)}
              className="border-input bg-background focus-visible:ring-ring h-10 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
            />
            {dateParam && (
              <Button type="button" variant="ghost" size="sm" onClick={() => updateDateParam('')}>
                Xóa ngày
              </Button>
            )}
          </div>
        }
        addLabel="Tạo suất chiếu"
        onAdd={() => setCreateOpen(true)}
      />

      <CreateShowtimeDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        isAdmin={isAdmin}
        lockedCinemaId={scope.cinemaId}
      />
    </div>
  );
}
