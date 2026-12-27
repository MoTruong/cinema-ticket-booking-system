// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUser, Cinema } from '@ctbs/shared';
import { AuthProvider } from '@/contexts/auth-context';
import { MISSING_CINEMA_ERROR_MESSAGE } from '@/lib/admin-users-api';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { resetAuthSessionForTests, setAuthenticatedSession } from '@/lib/auth-session';
import type { AuthUser } from '@/lib/auth-types';
import { queryClient } from '@/lib/query-client';
import { Component as AdminUsersPage } from './UsersPage';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STAFF_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const LOCKED_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CINEMA_LDH_ID = '11111111-1111-4111-8111-111111111111';
const CINEMA_TP_ID = '22222222-2222-4222-8222-222222222222';

const CINEMAS: Cinema[] = [
  {
    id: CINEMA_LDH_ID,
    name: 'AURA Làng Đại Học',
    slug: 'aura-lang-dai-hoc',
    address: 'Khu đô thị ĐHQG',
    city: 'TP. Hồ Chí Minh',
    phone: '0281234567',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: CINEMA_TP_ID,
    name: 'AURA Tân Phú',
    slug: 'aura-tan-phu',
    address: '30 Bờ Bao Tân Thắng',
    city: 'TP. Hồ Chí Minh',
    phone: '0287654321',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const USERS_FIXTURE: AdminUser[] = [
  {
    id: ADMIN_ID,
    email: 'admin@auracinema.vn',
    fullName: 'Nguyễn Quản Trị',
    phone: '0901111111',
    role: 'admin',
    cinemaId: null,
    cinemaName: null,
    isEmailVerified: true,
    isActive: true,
    lockedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: STAFF_ID,
    email: 'staff.ldh@auracinema.vn',
    fullName: 'Trần Nhân Viên',
    phone: '0902222222',
    role: 'staff',
    cinemaId: CINEMA_LDH_ID,
    cinemaName: 'AURA Làng Đại Học',
    isEmailVerified: true,
    isActive: true,
    lockedAt: null,
    createdAt: '2026-12-02T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: CUSTOMER_ID,
    email: 'khach@example.com',
    fullName: 'Lê Khách Hàng',
    phone: null,
    role: 'customer',
    cinemaId: null,
    cinemaName: null,
    isEmailVerified: true,
    isActive: true,
    lockedAt: null,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  },
  {
    id: LOCKED_ID,
    email: 'locked.mgr@auracinema.vn',
    fullName: 'Phạm Quản Lý Khóa',
    phone: '0903333333',
    role: 'manager',
    cinemaId: CINEMA_TP_ID,
    cinemaName: 'AURA Tân Phú',
    isEmailVerified: true,
    isActive: false,
    lockedAt: '2026-12-10T10:00:00.000Z',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  },
];

const CURRENT_ADMIN: AuthUser = {
  id: ADMIN_ID,
  email: 'admin@auracinema.vn',
  fullName: 'Nguyễn Quản Trị',
  phone: '0901111111',
  role: 'admin',
  cinemaId: null,
  isEmailVerified: true,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function Harness() {
  const [params] = useSearchParams();
  return (
    <>
      <AdminUsersPage />
      <output data-testid="url-query">{params.toString()}</output>
    </>
  );
}

function renderUsersPage(initialUrl = '/admin/users') {
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialUrl]}>
          <Routes>
            <Route path="/admin/users" element={<Harness />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

function mockDefaultGet(users = USERS_FIXTURE) {
  return vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
    if (path.startsWith('/cinemas')) {
      return {
        data: CINEMAS,
        pagination: { page: 1, pageSize: 100, totalItems: CINEMAS.length, totalPages: 1 },
      };
    }
    if (path.startsWith('/users')) {
      return {
        data: users,
        pagination: { page: 1, pageSize: 5, totalItems: users.length, totalPages: 1 },
      };
    }
    return [];
  });
}

describe('Admin UsersPage (S3-19)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionForTests();
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    setAuthenticatedSession('tok-adm', CURRENT_ADMIN);

    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders users table with role badges, cinema scope, lock state, and disables self-lock', async () => {
    const getSpy = mockDefaultGet();
    renderUsersPage();

    expect(await screen.findByText('Trần Nhân Viên')).toBeTruthy();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Nguyễn Quản Trị')).toBeTruthy();
    expect(within(table).getByText('Toàn chuỗi')).toBeTruthy();
    expect(within(table).getByText('Đã khóa')).toBeTruthy();
    expect(within(table).getByText('Bạn')).toBeTruthy();

    expect(getSpy).toHaveBeenCalledWith('/users?page=1&pageSize=5');
    expect(getSpy).toHaveBeenCalledWith('/cinemas?page=1&pageSize=100');

    const selfLockBtn = screen.getByRole('button', {
      name: 'Khóa Nguyễn Quản Trị',
    }) as HTMLButtonElement;
    expect(selfLockBtn.disabled).toBe(true);

    const staffLockBtn = screen.getByRole('button', {
      name: 'Khóa Trần Nhân Viên',
    }) as HTMLButtonElement;
    expect(staffLockBtn.disabled).toBe(false);
  });

  it('sends server-side search and filter query params and resets page on filter change', async () => {
    const getSpy = mockDefaultGet();
    renderUsersPage('/admin/users?page=2');

    await screen.findByText('Trần Nhân Viên');

    fireEvent.change(screen.getByLabelText('Vai trò'), { target: { value: 'staff' } });
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith('/users?page=1&pageSize=5&role=staff');
    });

    fireEvent.change(screen.getByLabelText('Cụm rạp'), { target: { value: CINEMA_TP_ID } });
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        `/users?page=1&pageSize=5&role=staff&cinemaId=${CINEMA_TP_ID}`,
      );
    });

    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'true' } });
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        `/users?page=1&pageSize=5&role=staff&cinemaId=${CINEMA_TP_ID}&isActive=true`,
      );
    });

    fireEvent.change(screen.getByLabelText('Tìm họ tên, email hoặc SĐT'), {
      target: { value: 'nhanvien' },
    });
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith(
        `/users?page=1&pageSize=5&q=nhanvien&role=staff&cinemaId=${CINEMA_TP_ID}&isActive=true`,
      );
    });
  });

  it('blocks creating staff or manager without cinemaId and submits POST /users once selected', async () => {
    mockDefaultGet();
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValue({
      ...USERS_FIXTURE[1],
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      fullName: 'Võ Nhân Viên Mới',
      email: 'moi@auracinema.vn',
      cinemaId: CINEMA_TP_ID,
      cinemaName: 'AURA Tân Phú',
    });

    renderUsersPage();
    await screen.findByText('Trần Nhân Viên');

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/Họ và tên/), {
      target: { value: 'Võ Nhân Viên Mới' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Email/), {
      target: { value: 'MOI@AuraCinema.VN' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Mật khẩu/), {
      target: { value: 'CinemaPass123!' },
    });

    // Leave cinema unselected for default 'staff' role -> inline error and no POST
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
    expect(within(dialog).getByText(MISSING_CINEMA_ERROR_MESSAGE)).toBeTruthy();
    expect(postSpy).not.toHaveBeenCalled();

    // Selecting admin disables cinema select; switching back to manager requires cinema
    const roleSelect = within(dialog).getByLabelText(/Vai trò/) as HTMLSelectElement;
    const cinemaSelect = within(dialog).getByLabelText(/Cụm rạp/) as HTMLSelectElement;
    fireEvent.change(roleSelect, { target: { value: 'admin' } });
    expect(cinemaSelect.disabled).toBe(true);

    fireEvent.change(roleSelect, { target: { value: 'manager' } });
    expect(cinemaSelect.disabled).toBe(false);
    fireEvent.change(cinemaSelect, { target: { value: CINEMA_TP_ID } });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/users', {
        fullName: 'Võ Nhân Viên Mới',
        email: 'moi@auracinema.vn',
        password: 'CinemaPass123!',
        phone: null,
        role: 'manager',
        cinemaId: CINEMA_TP_ID,
        isActive: true,
        isEmailVerified: true,
      });
    });

    expect(
      await screen.findByText('Đã tạo tài khoản Võ Nhân Viên Mới (moi@auracinema.vn).'),
    ).toBeTruthy();
  });

  it('shows inline email conflict error when POST /users returns EMAIL_ALREADY_EXISTS', async () => {
    mockDefaultGet();
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiClientError(409, 'EMAIL_ALREADY_EXISTS', 'Email is already registered'),
    );

    renderUsersPage();
    await screen.findByText('Trần Nhân Viên');

    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
    const dialog = await screen.findByRole('dialog');

    fireEvent.change(within(dialog).getByLabelText(/Họ và tên/), {
      target: { value: 'Trùng Email' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Email/), {
      target: { value: 'staff.ldh@auracinema.vn' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^Mật khẩu/), {
      target: { value: 'CinemaPass123!' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Cụm rạp/), {
      target: { value: CINEMA_LDH_ID },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));

    expect(
      await within(dialog).findAllByText('Email này đã được đăng ký trong hệ thống.'),
    ).toHaveLength(2);
  });

  it('confirms cinema reassignment, preserves draft if cancelled, and PATCHes once confirmed', async () => {
    mockDefaultGet();
    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({
      ...USERS_FIXTURE[1],
      cinemaId: CINEMA_TP_ID,
      cinemaName: 'AURA Tân Phú',
    });

    renderUsersPage();
    await screen.findByText('Trần Nhân Viên');

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa Trần Nhân Viên' }));
    const editDialog = await screen.findByRole('dialog');

    fireEvent.change(within(editDialog).getByLabelText(/Cụm rạp/), {
      target: { value: CINEMA_TP_ID },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Lưu thay đổi' }));

    const confirmDialog = await screen.findByRole('dialog');
    expect(within(confirmDialog).getByText('Xác nhận thay đổi phân quyền')).toBeTruthy();
    expect(
      within(confirmDialog).getByText('Cụm rạp: AURA Làng Đại Học → AURA Tân Phú'),
    ).toBeTruthy();
    expect(patchSpy).not.toHaveBeenCalled();

    // Cancel returns to edit dialog preserving selected cinema draft
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Hủy' }));
    const reopenedEdit = await screen.findByRole('dialog');
    expect((within(reopenedEdit).getByLabelText(/Cụm rạp/) as HTMLSelectElement).value).toBe(
      CINEMA_TP_ID,
    );

    fireEvent.click(within(reopenedEdit).getByRole('button', { name: 'Lưu thay đổi' }));
    const secondConfirm = await screen.findByRole('dialog');
    fireEvent.click(within(secondConfirm).getByRole('button', { name: 'Xác nhận lưu' }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(`/users/${STAFF_ID}`, {
        cinemaId: CINEMA_TP_ID,
      });
    });

    expect(await screen.findByText('Đã cập nhật phân quyền cho Trần Nhân Viên.')).toBeTruthy();
  });

  it('requires cinema when promoting customer to manager, and saves profile edits directly without confirmation', async () => {
    mockDefaultGet();
    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({
      ...USERS_FIXTURE[2],
      fullName: 'Lê Khách Cập Nhật',
    });

    renderUsersPage();
    await screen.findByText('Lê Khách Hàng');

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa Lê Khách Hàng' }));
    const dialog = await screen.findByRole('dialog');

    // Clicking save immediately with zero changes warns locally
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(within(dialog).getByText('Chưa có thông tin nào thay đổi.')).toBeTruthy();
    expect(patchSpy).not.toHaveBeenCalled();

    // Switching role to manager without selecting cinema shows inline error
    fireEvent.change(within(dialog).getByLabelText(/Vai trò/), {
      target: { value: 'manager' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(within(dialog).getByText(MISSING_CINEMA_ERROR_MESSAGE)).toBeTruthy();
    expect(patchSpy).not.toHaveBeenCalled();

    // Switch back to customer and change only fullName -> direct PATCH without confirm modal
    fireEvent.change(within(dialog).getByLabelText(/Vai trò/), {
      target: { value: 'customer' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Họ và tên/), {
      target: { value: 'Lê Khách Cập Nhật' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(`/users/${CUSTOMER_ID}`, {
        fullName: 'Lê Khách Cập Nhật',
      });
    });

    expect(
      await screen.findByText('Đã cập nhật thông tin người dùng Lê Khách Cập Nhật.'),
    ).toBeTruthy();
  });

  it('requires confirmation to lock (with session revocation notice) and unlock a user account', async () => {
    mockDefaultGet();
    const patchSpy = vi
      .spyOn(apiClient, 'patch')
      .mockResolvedValueOnce({
        ...USERS_FIXTURE[1],
        isActive: false,
        lockedAt: '2026-12-25T07:00:00Z',
      })
      .mockResolvedValueOnce({ ...USERS_FIXTURE[3], isActive: true, lockedAt: null });

    renderUsersPage();
    await screen.findByText('Trần Nhân Viên');

    fireEvent.click(screen.getByRole('button', { name: 'Khóa Trần Nhân Viên' }));
    const lockDialog = await screen.findByRole('dialog');
    expect(within(lockDialog).getByText('Xác nhận khóa tài khoản')).toBeTruthy();
    expect(within(lockDialog).getByText(/refresh token/)).toBeTruthy();

    fireEvent.click(within(lockDialog).getByRole('button', { name: 'Khóa tài khoản' }));
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(`/users/${STAFF_ID}`, { isActive: false });
    });
    expect(
      await screen.findByText(
        'Đã khóa tài khoản Trần Nhân Viên. Toàn bộ phiên đăng nhập cũ đã bị thu hồi.',
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Mở khóa Phạm Quản Lý Khóa' }));
    const unlockDialog = await screen.findByRole('dialog');
    expect(within(unlockDialog).getByText('Xác nhận mở khóa tài khoản')).toBeTruthy();

    fireEvent.click(within(unlockDialog).getByRole('button', { name: 'Mở khóa tài khoản' }));
    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(`/users/${LOCKED_ID}`, { isActive: true });
    });
    expect(await screen.findByText('Đã mở khóa tài khoản Phạm Quản Lý Khóa.')).toBeTruthy();
  });

  it('renders empty and error states cleanly in AdminTable', async () => {
    mockDefaultGet([]);
    renderUsersPage();
    expect(await screen.findByText('Không có dữ liệu phù hợp.')).toBeTruthy();
    expect(screen.getByText('Không có người dùng')).toBeTruthy();

    cleanup();
    queryClient.clear();
    setAuthenticatedSession('tok-adm', CURRENT_ADMIN);
    vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('API unavailable'));
    renderUsersPage();
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
