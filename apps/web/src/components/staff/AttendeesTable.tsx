import { useSearchParams } from 'react-router';
import {
  AdminTable,
  readTableQuery,
  StatusBadge,
  type AdminTableColumn,
} from '@/components/admin/AdminTable';
import { useShowtimeAttendees } from '@/hooks/use-staff';
import { formatVnTime } from '@/lib/format';
import type { ShowtimeAttendee } from '@/lib/staff-api';

const columns: AdminTableColumn<ShowtimeAttendee>[] = [
  { header: 'Mã vé', render: (row) => row.ticketQrCode ?? row.bookingCode },
  { header: 'Ghế', render: (row) => `${row.seatCode} · ${row.seatType.toUpperCase()}` },
  { header: 'Khách hàng', render: (row) => row.customerName },
  { header: 'Số điện thoại', render: (row) => row.customerPhone },
  {
    header: 'Trạng thái',
    render: (row) => (
      <StatusBadge tone={row.checkInStatus === 'checked_in' ? 'green' : 'amber'}>
        {row.checkInStatus === 'checked_in' ? 'Đã soát' : 'Chưa soát'}
      </StatusBadge>
    ),
  },
  { header: 'Giờ soát', render: (row) => (row.checkedInAt ? formatVnTime(row.checkedInAt) : '—') },
];

export function AttendeesTable({ showtimeId }: { showtimeId: string }) {
  const [params] = useSearchParams();
  const { q, page, pageSize } = readTableQuery(params);
  const rawStatus = params.get('status') ?? '';
  const status = rawStatus === 'checked_in' || rawStatus === 'not_checked_in' ? rawStatus : '';
  const attendees = useShowtimeAttendees(showtimeId, { q, status, page, pageSize });
  const summary = attendees.data?.summary;

  return (
    <section className="space-y-3">
      {summary && (
        <div className="grid grid-cols-2 gap-3" aria-live="polite">
          <p className="rounded-xl border bg-card p-4 font-semibold">
            Đã soát {summary?.checkedInCount ?? 0}/{summary?.totalValidTickets ?? 0} vé
          </p>
          <p className="rounded-xl border bg-card p-4 font-semibold text-muted-foreground">
            Chưa soát {summary.notCheckedInCount} vé
          </p>
        </div>
      )}
      <AdminTable
        rows={attendees.data?.data ?? []}
        rowKey={(row) => row.bookingSeatId}
        columns={columns}
        renderMobileRow={(row) => (
          <div className="space-y-2">
            <p className="font-semibold">
              {row.seatCode} · {row.customerName}
            </p>
            <p className="break-all text-xs text-muted-foreground">
              {row.ticketQrCode ?? row.bookingCode}
            </p>
            <StatusBadge tone={row.checkInStatus === 'checked_in' ? 'green' : 'amber'}>
              {row.checkInStatus === 'checked_in' ? 'Đã soát' : 'Chưa soát'}
            </StatusBadge>
          </div>
        )}
        total={attendees.data?.pagination.totalItems ?? 0}
        unit="vé"
        isLoading={attendees.isPending}
        isError={attendees.isError}
        search={{ placeholder: 'Tìm mã vé, khách hoặc SĐT' }}
        selects={[
          {
            label: 'Trạng thái',
            param: 'status',
            options: [
              { label: 'Chưa soát', value: 'not_checked_in' },
              { label: 'Đã soát', value: 'checked_in' },
            ],
          },
        ]}
      />
    </section>
  );
}
