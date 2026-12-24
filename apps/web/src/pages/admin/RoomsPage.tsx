import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SCREEN_FORMATS,
  type Cinema,
  type PaginatedShowtimesResponse,
  type Screen,
  type ShowtimeSeatMapResponse,
  type ScreenFormat,
  type SeatType,
} from '@ctbs/shared';
import {
  AdminTable,
  readTableQuery,
  SELECT_CLASS,
  StatusBadge,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import { SeatImage } from '@/components/seat-map/SeatButton';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError, SubmitButton, TextField } from '@/components/ui/form-field';
import { SHOWTIME_OPS_KEYS, useCinemaScreensQuery } from '@/hooks/use-showtime-ops';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { getApiErrorMessage } from '@/lib/form-errors';
import {
  buildSeatLayout,
  countSeatsByType,
  ROW_LABELS,
  rowTypesFromSeats,
  SCREEN_COL_COUNT,
  SEAT_TYPE_LABELS,
  SEATS_PER_ROW,
} from '@/lib/seat-layout';
import { cn } from '@/lib/utils';

const SEAT_TYPES = Object.keys(SEAT_TYPE_LABELS) as SeatType[];

// same mix as the seed rooms: 3 standard, 4 VIP, 1 couple row
const DEFAULT_ROWS: SeatType[] = [
  'standard',
  'standard',
  'standard',
  'vip',
  'vip',
  'vip',
  'vip',
  'couple',
];

function mapScreenError(err: unknown): string {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case 'SCREEN_NAME_CONFLICT':
        return 'Tên phòng đã tồn tại trong cụm rạp này.';
      case 'SCREEN_SEATS_IN_USE':
        return 'Phòng đã có vé được đặt nên không thể thay sơ đồ.';
      case 'VALIDATION_ERROR':
        return 'Sơ đồ hoặc thông tin phòng chưa hợp lệ, vui lòng kiểm tra lại.';
    }
  }
  return getApiErrorMessage(err);
}

// shortcut: there is no admin GET for a screen's seats, so read them through the screen's newest
// showtime among the cinema's latest 100 (null = none found); switch to GET /screens/:id/seats once it exists.
async function fetchCurrentRowTypes(cinemaId: string, screen: Screen): Promise<SeatType[] | null> {
  const list = await apiClient.get<PaginatedShowtimesResponse>(
    `/showtimes?cinemaId=${encodeURIComponent(cinemaId)}&pageSize=100&sortBy=createdAt&sortOrder=desc`,
  );
  const showtime = list.data.find((s) => s.screenId === screen.id);
  if (!showtime) return null;
  const map = await apiClient.get<ShowtimeSeatMapResponse>(
    `/showtimes/${encodeURIComponent(showtime.id)}/seats`,
  );
  return rowTypesFromSeats(map.seats, screen.rowCount);
}

/** Mirrors the customer SeatMap: seats 12→7, aisle, 6→1; a couple row is centred only when it is the last row. */
function SeatLayoutPreview({ rowTypes }: { rowTypes: SeatType[] }) {
  const counts = countSeatsByType(rowTypes);
  const seat = (type: SeatType, key: number) => (
    <SeatImage
      key={key}
      type={type}
      state="available"
      className={type === 'couple' ? 'h-5 w-[42px]' : 'h-5 w-5'}
    />
  );

  return (
    <div className="space-y-4">
      <div aria-live="polite">
        <p className="text-sm font-semibold">
          Sức chứa: {rowTypes.length * SEATS_PER_ROW} ghế · {rowTypes.length} hàng
        </p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {SEAT_TYPES.map((type) => (
            <span key={type} className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <SeatImage
                type={type}
                state="available"
                className={type === 'couple' ? 'h-[22px] w-10' : 'h-[22px] w-[22px]'}
              />
              {SEAT_TYPE_LABELS[type]}: {counts[type]}
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-white p-4">
        <div className="mx-auto w-max">
          <svg viewBox="0 0 540 22" className="mx-auto w-full max-w-[300px]" aria-hidden="true">
            <path
              d="M 10 19 Q 270 2 530 19"
              stroke="#c084fc"
              strokeWidth="2.5"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
          <p className="mt-1 mb-4 text-center text-[10px] font-semibold tracking-[0.5em] text-purple-400">
            MÀN HÌNH
          </p>
          <div className="flex flex-col gap-1" aria-hidden="true">
            {rowTypes.map((type, i) => {
              const label = (
                <span className="w-4 shrink-0 text-center text-[11px] font-semibold text-gray-400">
                  {ROW_LABELS[i]}
                </span>
              );
              // a couple seat spans two seats, so each side of the aisle holds half as many
              const half = type === 'couple' ? SEATS_PER_ROW / 4 : SEATS_PER_ROW / 2;
              return (
                <div key={i} className="flex items-center gap-1.5">
                  {label}
                  {type === 'couple' && i === rowTypes.length - 1 ? (
                    <div className="flex flex-1 justify-center gap-0.5">
                      {Array.from({ length: SEATS_PER_ROW / 2 }, (_, k) => seat(type, k))}
                    </div>
                  ) : (
                    <>
                      <div className="flex gap-0.5">
                        {Array.from({ length: half }, (_, k) => seat(type, k))}
                      </div>
                      <div className="w-4 shrink-0" />
                      <div className="flex gap-0.5">
                        {Array.from({ length: half }, (_, k) => seat(type, k))}
                      </div>
                    </>
                  )}
                  {label}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ScreenDialogProps {
  cinemaId: string;
  /** null = create a new screen; otherwise replace this screen's seat layout. */
  screen: Screen | null;
  onClose: () => void;
}

function ScreenLayoutDialog({ cinemaId, screen, onClose }: ScreenDialogProps) {
  const queryClient = useQueryClient();
  // a screen created here whose layout PUT failed: retry the PUT without creating it again
  const [created, setCreated] = useState<Screen | null>(null);
  const target = screen ?? created;
  const [name, setName] = useState('');
  const [formats, setFormats] = useState<ScreenFormat[]>(['2D']);
  const [rowTypes, setRowTypes] = useState<SeatType[]>(() =>
    target ? Array.from({ length: target.rowCount }, () => 'standard') : DEFAULT_ROWS,
  );
  const [formError, setFormError] = useState('');
  const unsupportedGrid = screen !== null && screen.colCount !== SCREEN_COL_COUNT;

  const current = useQuery({
    queryKey: ['admin', 'screen-layout', screen?.id],
    queryFn: () => fetchCurrentRowTypes(cinemaId, screen!),
    enabled: screen !== null && !unsupportedGrid,
    staleTime: 0,
  });
  useEffect(() => {
    if (current.data) setRowTypes(current.data);
  }, [current.data]);
  let layoutNote = '';
  if (current.isLoading) layoutNote = 'Đang tải sơ đồ hiện tại…';
  else if (current.isError)
    layoutNote = 'Không tải được sơ đồ hiện tại, form bắt đầu với toàn ghế thường.';
  else if (current.data === null)
    layoutNote =
      'Phòng chưa có suất chiếu nên chưa đọc được sơ đồ hiện tại, form bắt đầu với toàn ghế thường.';

  const save = useMutation({
    mutationFn: async () => {
      let saveTarget = target;
      if (!saveTarget) {
        saveTarget = await apiClient.post<Screen>(
          `/cinemas/${encodeURIComponent(cinemaId)}/screens`,
          {
            name: name.trim(),
            supportedFormats: formats,
            rowCount: rowTypes.length,
            colCount: SCREEN_COL_COUNT,
            isActive: true,
          },
        );
        setCreated(saveTarget);
      }
      await apiClient.put(`/screens/${encodeURIComponent(saveTarget.id)}/seats`, {
        seats: buildSeatLayout(rowTypes),
      });
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: SHOWTIME_OPS_KEYS.screens(cinemaId) }),
  });

  function setRowCount(value: number) {
    const count = Math.min(ROW_LABELS.length, Math.max(1, value || 1));
    setRowTypes((rows) =>
      Array.from({ length: count }, (_, i) => rows[i] ?? rows[rows.length - 1] ?? 'standard'),
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    if (!target && formats.length === 0) {
      setFormError('Chọn ít nhất một định dạng chiếu.');
      return;
    }
    if (
      screen &&
      !window.confirm(
        `Thay toàn bộ sơ đồ ghế của “${screen.name}”? Sơ đồ cũ sẽ bị xóa và không khôi phục được.`,
      )
    ) {
      return;
    }
    try {
      await save.mutateAsync();
      onClose();
    } catch (err) {
      setFormError(
        created
          ? `Đã tạo phòng nhưng chưa lưu được sơ đồ: ${mapScreenError(err)} Bấm lưu để thử lại.`
          : mapScreenError(err),
      );
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={target ? `Thay sơ đồ ghế · ${target.name}` : 'Thêm phòng chiếu'}
      description={
        target
          ? undefined
          : `Mỗi hàng có ${SEATS_PER_ROW} ghế, lối đi ở giữa. Chọn loại ghế cho từng hàng.`
      }
      className="max-w-3xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <FormError>{formError}</FormError>
        {unsupportedGrid && (
          <FormError>
            {`Phòng này dùng lưới ${screen.colCount} cột, form chỉ hỗ trợ phòng ${SEATS_PER_ROW} ghế mỗi hàng.`}
          </FormError>
        )}
        {layoutNote && (
          <p className="text-muted-foreground text-sm" aria-live="polite">
            {layoutNote}
          </p>
        )}

        {!target && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Tên phòng"
              required
              maxLength={100}
              placeholder="Phòng 04"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">
                Định dạng <span className="text-destructive">*</span>
              </legend>
              <div className="flex h-10 items-center gap-4">
                {SCREEN_FORMATS.map((f) => (
                  <label key={f} className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="accent-primary size-4"
                      checked={formats.includes(f)}
                      onChange={(e) =>
                        setFormats((prev) =>
                          e.target.checked ? [...prev, f] : prev.filter((x) => x !== f),
                        )
                      }
                    />
                    {f}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {!target && (
              <TextField
                label="Số hàng ghế"
                type="number"
                required
                min={1}
                max={ROW_LABELS.length}
                hint={`Tối đa ${ROW_LABELS.length} hàng (A–Z).`}
                value={rowTypes.length}
                onChange={(e) => setRowCount(Number(e.target.value))}
              />
            )}
            <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
              {rowTypes.map((type, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-muted-foreground w-5 text-sm font-semibold">
                    {ROW_LABELS[i]}
                  </span>
                  <select
                    aria-label={`Loại ghế hàng ${ROW_LABELS[i]}`}
                    className={cn(SELECT_CLASS, 'h-9 w-full')}
                    value={type}
                    disabled={unsupportedGrid}
                    onChange={(e) =>
                      setRowTypes((rows) =>
                        rows.map((r, j) => (j === i ? (e.target.value as SeatType) : r)),
                      )
                    }
                  >
                    {SEAT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {SEAT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
          <SeatLayoutPreview rowTypes={rowTypes} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy
          </Button>
          <SubmitButton isPending={save.isPending} disabled={unsupportedGrid || current.isLoading}>
            {target ? 'Lưu sơ đồ' : 'Tạo phòng'}
          </SubmitButton>
        </div>
      </form>
    </Dialog>
  );
}

/** Admin: list a cinema's screens, add a screen with its seat layout, or replace a layout. */
export function Component() {
  const { cinemaId = '' } = useParams();
  const [params] = useSearchParams();
  const { page, pageSize } = readTableQuery(params);
  // undefined = closed, null = create, Screen = replace that screen's layout
  const [dialogScreen, setDialogScreen] = useState<Screen | null | undefined>(undefined);

  const cinema = useQuery({
    queryKey: ['cinemas', cinemaId],
    queryFn: () => apiClient.get<Cinema>(`/cinemas/${encodeURIComponent(cinemaId)}`),
    enabled: cinemaId.length > 0,
  });
  const screens = useCinemaScreensQuery(cinemaId);
  const allScreens = screens.data ?? [];

  const columns: AdminTableColumn<Screen>[] = [
    { header: 'Phòng chiếu', render: (s) => <span className="font-medium">{s.name}</span> },
    { header: 'Định dạng', render: (s) => s.supportedFormats.join(', ') },
    {
      header: 'Kích thước',
      render: (s) =>
        s.colCount === SCREEN_COL_COUNT
          ? `${s.rowCount} hàng × ${SEATS_PER_ROW} ghế`
          : `${s.rowCount} hàng × ${s.colCount} cột`,
    },
    {
      header: 'Trạng thái',
      render: (s) => (
        <StatusBadge tone={s.isActive ? 'green' : 'amber'}>
          {s.isActive ? 'Hoạt động' : 'Tạm đóng'}
        </StatusBadge>
      ),
    },
    {
      header: 'Thao tác',
      render: (s) => (
        <Button type="button" size="sm" variant="outline" onClick={() => setDialogScreen(s)}>
          Thay sơ đồ
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <Link
        to="/admin/cinemas"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Quản lý cụm rạp
      </Link>
      <div>
        <h1 className="text-2xl font-bold">Phòng chiếu & Sơ đồ ghế</h1>
        <p className="text-muted-foreground text-sm">
          {cinema.data
            ? `${cinema.data.name} · ${cinema.data.address}`
            : cinema.isError
              ? 'Không tìm thấy cụm rạp'
              : '…'}
        </p>
      </div>

      <AdminTable
        rows={allScreens.slice((page - 1) * pageSize, page * pageSize)}
        rowKey={(s) => s.id}
        columns={columns}
        total={allScreens.length}
        unit="phòng chiếu"
        isLoading={screens.isPending}
        isError={screens.isError}
        addLabel="Thêm phòng chiếu"
        onAdd={() => setDialogScreen(null)}
      />

      {dialogScreen !== undefined && (
        <ScreenLayoutDialog
          cinemaId={cinemaId}
          screen={dialogScreen}
          onClose={() => setDialogScreen(undefined)}
        />
      )}
    </div>
  );
}
