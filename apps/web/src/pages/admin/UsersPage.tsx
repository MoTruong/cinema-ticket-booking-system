import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminUser, UpdateAdminUserRequest } from '@ctbs/shared';
import { AdminTable, StatusBadge, type AdminTableColumn } from '@/components/admin/AdminTable';
import { ConfirmActionDialog } from '@/components/admin/ConfirmActionDialog';
import {
  CreateUserDialog,
  EditUserDialog,
  type PendingUserUpdateConfirm,
} from '@/components/admin/UserFormDialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import {
  useAdminUserCinemasQuery,
  useAdminUsersQuery,
  useUpdateAdminUserMutation,
} from '@/hooks/use-admin-users';
import {
  mapAdminUserError,
  parseAdminUserSearchParams,
  requiresCinemaScope,
  USER_ROLE_META,
  USER_ROLE_OPTIONS,
  USER_STATUS_OPTIONS,
  type EditUserFormValues,
} from '@/lib/admin-users-api';
import type { AuthUser } from '@/lib/auth-types';
import { formatVnDate } from '@/lib/format';

type PendingConfirmState =
  | { kind: 'lock'; user: AdminUser }
  | { kind: 'unlock'; user: AdminUser }
  | ({ kind: 'update' } & PendingUserUpdateConfirm);

interface EditingState {
  user: AdminUser;
  draftValues?: EditUserFormValues;
}

function toAuthUserSnapshot(user: AdminUser): AuthUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    cinemaId: user.cinemaId,
    isEmailVerified: user.isEmailVerified,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/** Admin user, role, cinema-scope assignment, and account lock management page. */
export function Component() {
  const [params] = useSearchParams();
  const queryParams = parseAdminUserSearchParams(params);
  const { user: authUser, updateUser: syncAuthUser } = useAuth();

  const usersQuery = useAdminUsersQuery(queryParams);
  const cinemasQuery = useAdminUserCinemasQuery();
  const updateMutation = useUpdateAdminUserMutation();

  const cinemas = cinemasQuery.data ?? [];
  const cinemaNameMap = useMemo(
    () => new Map(cinemas.map((cinema) => [cinema.id, cinema.name])),
    [cinemas],
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [editingState, setEditingState] = useState<EditingState | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(null);
  const [confirmError, setConfirmError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  function syncIfSelf(updated: AdminUser) {
    if (updated.id === authUser?.id) {
      syncAuthUser(toAuthUserSnapshot(updated));
    }
  }

  function openCreateDialog() {
    setStatusMessage('');
    setCreateOpen(true);
  }

  function openEditDialog(target: AdminUser) {
    setStatusMessage('');
    setConfirmError('');
    setPendingConfirm(null);
    setEditingState({ user: target });
  }

  function openStatusConfirm(kind: 'lock' | 'unlock', target: AdminUser) {
    setStatusMessage('');
    setConfirmError('');
    setEditingState(null);
    setPendingConfirm({ kind, user: target });
  }

  async function handleConfirmSubmit() {
    if (!pendingConfirm) return;
    setConfirmError('');

    const target = pendingConfirm.user;
    let payload: UpdateAdminUserRequest;
    let successText: string;

    if (pendingConfirm.kind === 'lock') {
      payload = { isActive: false };
      successText = `Đã khóa tài khoản ${target.fullName}. Toàn bộ phiên đăng nhập cũ đã bị thu hồi.`;
    } else if (pendingConfirm.kind === 'unlock') {
      payload = { isActive: true };
      successText = `Đã mở khóa tài khoản ${target.fullName}.`;
    } else if (pendingConfirm.kind === 'update') {
      payload = pendingConfirm.payload;
      successText = `Đã cập nhật phân quyền cho ${target.fullName}.`;
    } else {
      return;
    }

    try {
      const updated = await updateMutation.mutateAsync({ userId: target.id, payload });
      syncIfSelf(updated);
      setPendingConfirm(null);
      setEditingState(null);
      setStatusMessage(successText);
    } catch (err) {
      const mapped = mapAdminUserError(err);
      setConfirmError(mapped.formError);
    }
  }

  const columns: AdminTableColumn<AdminUser>[] = [
    {
      header: 'Người dùng',
      render: (row) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5 font-medium">
            <span>{row.fullName}</span>
            {row.id === authUser?.id && (
              <span className="bg-secondary text-secondary-foreground rounded px-1.5 py-0.5 text-[11px] font-semibold">
                Bạn
              </span>
            )}
          </div>
          <div className="text-muted-foreground text-xs">{row.email}</div>
          {!row.isEmailVerified && (
            <div className="text-xs text-amber-700">Chưa xác thực email</div>
          )}
        </div>
      ),
    },
    {
      header: 'SĐT',
      render: (row) => <span className="whitespace-nowrap">{row.phone ?? '—'}</span>,
    },
    {
      header: 'Vai trò',
      render: (row) => {
        const meta = USER_ROLE_META[row.role];
        return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
      },
    },
    {
      header: 'Cụm rạp',
      render: (row) => {
        if (requiresCinemaScope(row.role)) {
          return (
            row.cinemaName ??
            (row.cinemaId ? cinemaNameMap.get(row.cinemaId) : null) ??
            'Chưa gán cụm rạp'
          );
        }
        if (row.role === 'admin') {
          return <span className="text-muted-foreground">Toàn chuỗi</span>;
        }
        return <span className="text-muted-foreground">—</span>;
      },
    },
    {
      header: 'Trạng thái',
      render: (row) => (
        <div className="space-y-1">
          <StatusBadge tone={row.isActive ? 'green' : 'red'}>
            {row.isActive ? 'Hoạt động' : 'Đã khóa'}
          </StatusBadge>
          {!row.isActive && row.lockedAt && (
            <div className="text-muted-foreground text-xs whitespace-nowrap">
              Khóa {formatVnDate(row.lockedAt)}
            </div>
          )}
        </div>
      ),
    },
    {
      header: 'Ngày tạo',
      render: (row) => <span className="whitespace-nowrap">{formatVnDate(row.createdAt)}</span>,
    },
    {
      header: 'Thao tác',
      render: (row) => {
        const isSelf = row.id === authUser?.id;
        return (
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`Chỉnh sửa ${row.fullName}`}
              onClick={() => openEditDialog(row)}
            >
              Chỉnh sửa
            </Button>
            {row.isActive ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={isSelf}
                title={isSelf ? 'Không thể tự khóa tài khoản đang đăng nhập' : undefined}
                aria-label={`Khóa ${row.fullName}`}
                onClick={() => openStatusConfirm('lock', row)}
              >
                Khóa
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Mở khóa ${row.fullName}`}
                onClick={() => openStatusConfirm('unlock', row)}
              >
                Mở khóa
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const selects = [
    {
      label: 'Vai trò',
      param: 'role',
      options: USER_ROLE_OPTIONS,
    },
    {
      label: 'Cụm rạp',
      param: 'cinemaId',
      options: cinemas.map((cinema) => ({ label: cinema.name, value: cinema.id })),
    },
    {
      label: 'Trạng thái',
      param: 'isActive',
      options: USER_STATUS_OPTIONS,
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Quản lý người dùng</h1>
        <p className="text-muted-foreground text-sm">
          Tìm kiếm, tạo tài khoản, gán vai trò, phân công cụm rạp và khóa hoặc mở tài khoản.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          <span>{statusMessage}</span>
          <button
            type="button"
            aria-label="Ẩn thông báo"
            onClick={() => setStatusMessage('')}
            className="focus-visible:ring-ring rounded px-1.5 py-0.5 text-xs font-medium text-emerald-800 hover:underline focus-visible:ring-2 focus-visible:outline-none"
          >
            Đóng
          </button>
        </div>
      )}

      <AdminTable
        rows={usersQuery.data?.data ?? []}
        rowKey={(user) => user.id}
        columns={columns}
        total={usersQuery.data?.pagination.totalItems ?? 0}
        unit="người dùng"
        isLoading={usersQuery.isPending}
        isError={usersQuery.isError}
        search={{ placeholder: 'Tìm họ tên, email hoặc SĐT' }}
        selects={selects}
        addLabel="Tạo tài khoản"
        onAdd={openCreateDialog}
      />

      {createOpen && (
        <CreateUserDialog
          open={createOpen}
          cinemas={cinemas}
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => {
            setCreateOpen(false);
            setStatusMessage(`Đã tạo tài khoản ${created.fullName} (${created.email}).`);
          }}
        />
      )}

      {editingState && !pendingConfirm && (
        <EditUserDialog
          open
          user={editingState.user}
          initialValues={editingState.draftValues}
          cinemas={cinemas}
          cinemaNameMap={cinemaNameMap}
          isSelf={editingState.user.id === authUser?.id}
          onClose={() => setEditingState(null)}
          onSaved={(updated) => {
            syncIfSelf(updated);
            setEditingState(null);
            setStatusMessage(`Đã cập nhật thông tin người dùng ${updated.fullName}.`);
          }}
          onRequestPrivilegedConfirm={(confirm) => {
            setConfirmError('');
            setEditingState({ user: confirm.user, draftValues: confirm.formValues });
            setPendingConfirm({ kind: 'update', ...confirm });
          }}
        />
      )}

      {pendingConfirm && (
        <ConfirmActionDialog
          open
          onClose={() => {
            setConfirmError('');
            setPendingConfirm(null);
          }}
          onConfirm={handleConfirmSubmit}
          isPending={updateMutation.isPending}
          error={confirmError}
          title={
            pendingConfirm.kind === 'lock'
              ? 'Xác nhận khóa tài khoản'
              : pendingConfirm.kind === 'unlock'
                ? 'Xác nhận mở khóa tài khoản'
                : 'Xác nhận thay đổi phân quyền'
          }
          description={
            pendingConfirm.kind === 'lock'
              ? `Bạn có chắc chắn muốn khóa tài khoản ${pendingConfirm.user.fullName} (${pendingConfirm.user.email})?`
              : pendingConfirm.kind === 'unlock'
                ? `Mở khóa tài khoản ${pendingConfirm.user.fullName} (${pendingConfirm.user.email}) để cho phép đăng nhập trở lại.`
                : `Áp dụng thay đổi phân quyền cho ${pendingConfirm.user.fullName} (${pendingConfirm.user.email}):`
          }
          details={pendingConfirm.kind === 'update' ? pendingConfirm.changes : undefined}
          warning={
            pendingConfirm.kind === 'lock'
              ? 'Tài khoản sẽ không thể đăng nhập và toàn bộ phiên đăng nhập hiện tại (refresh token) sẽ bị thu hồi ngay lập tức.'
              : pendingConfirm.kind === 'update'
                ? 'Thay đổi vai trò hoặc cụm rạp sẽ áp dụng cho các phiên đăng nhập và lần làm mới token tiếp theo của người dùng.'
                : undefined
          }
          confirmLabel={
            pendingConfirm.kind === 'lock'
              ? 'Khóa tài khoản'
              : pendingConfirm.kind === 'unlock'
                ? 'Mở khóa tài khoản'
                : 'Xác nhận lưu'
          }
          variant={pendingConfirm.kind === 'lock' ? 'destructive' : 'default'}
        />
      )}
    </div>
  );
}
