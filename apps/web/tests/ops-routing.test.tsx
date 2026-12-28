// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/auth-context';
import { canAccessOpsSection, getOpsNavGroups, getOpsScope } from '@/hooks/use-ops';
import { apiClient } from '@/lib/api-client';
import { resetAuthSessionForTests, setAuthenticatedSession } from '@/lib/auth-session';
import type { AuthenticatedRole, AuthUser } from '@/lib/auth-types';
import { queryClient } from '@/lib/query-client';
import { routes } from '@/routes/router';

function makeUser(role: AuthenticatedRole, cinemaId: string | null = null): AuthUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${role}@cinema.local`,
    fullName: `Nhân sự ${role}`,
    phone: null,
    role,
    cinemaId:
      cinemaId ??
      (role === 'staff' || role === 'manager' ? '22222222-2222-4222-8222-222222222222' : null),
    isEmailVerified: true,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function renderAtPath(initialEntry: string) {
  const memoryRouter = createMemoryRouter(routes, { initialEntries: [initialEntry] });
  return {
    memoryRouter,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={memoryRouter} />
        </AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('Ops routing, layout, and role scope', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionForTests();
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path === '/showtimes/st-123') {
        return {
          id: 'st-123',
          cinemaId: '22222222-2222-4222-8222-222222222222',
          movieTitle: 'Phim A',
          cinemaName: 'Aura Làng Đại Học',
          screenName: 'Phòng 1',
          startsAt: '2026-12-23T12:00:00.000Z',
          status: 'on_sale',
        } as never;
      }
      if (path.startsWith('/showtimes/st-123/attendees?')) {
        return {
          showtimeId: 'st-123',
          summary: { totalValidTickets: 0, checkedInCount: 0, notCheckedInCount: 0 },
          data: [],
          pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 0 },
        } as never;
      }
      return { id: '22222222-2222-4222-8222-222222222222', name: 'Aura Làng Đại Học' } as never;
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('derives role access, shared nav groups, and chain vs single-cinema scope', () => {
    expect(canAccessOpsSection('customer', 'staff')).toBe(false);
    expect(canAccessOpsSection('staff', 'staff')).toBe(true);
    expect(canAccessOpsSection('staff', 'manager')).toBe(false);
    expect(canAccessOpsSection('manager', 'staff')).toBe(true);
    expect(canAccessOpsSection('manager', 'admin')).toBe(false);
    expect(canAccessOpsSection('admin', 'admin')).toBe(true);

    expect(getOpsNavGroups('customer')).toEqual([]);
    expect(getOpsNavGroups('staff').map((g) => g.section)).toEqual(['staff']);
    expect(getOpsNavGroups('manager').map((g) => g.section)).toEqual(['manager', 'staff']);
    expect(getOpsNavGroups('admin').map((g) => g.section)).toEqual(['admin', 'manager', 'staff']);

    expect(getOpsScope('admin', null)).toEqual({
      kind: 'chain',
      cinemaId: null,
      label: 'Phạm vi: Toàn chuỗi rạp',
    });
    expect(getOpsScope('manager', '22222222-2222-4222-8222-222222222222', 'Aura Tân Phú')).toEqual({
      kind: 'cinema',
      cinemaId: '22222222-2222-4222-8222-222222222222',
      label: 'Cụm rạp: Aura Tân Phú',
    });
  });

  it('redirects customer on /admin and staff on /manager to 403 Forbidden', async () => {
    setAuthenticatedSession('tok-cust', makeUser('customer'));
    renderAtPath('/admin');
    expect(await screen.findByText('403')).toBeTruthy();
    expect(screen.getByText('Không có quyền truy cập')).toBeTruthy();

    cleanup();
    setAuthenticatedSession('tok-staff', makeUser('staff'));
    renderAtPath('/manager');
    expect(await screen.findByText('403')).toBeTruthy();
    expect(screen.getByText('Không có quyền truy cập')).toBeTruthy();
  });

  it('supports deep URL reload for staff, manager, and admin inside OpsLayout', async () => {
    setAuthenticatedSession('tok-staff', makeUser('staff'));
    renderAtPath('/staff/showtimes/st-123/attendees');
    expect(await screen.findByRole('heading', { name: 'Khán giả · Phim A' })).toBeTruthy();
    expect(screen.getByText('staff')).toBeTruthy();
    expect((await screen.findByTestId('ops-scope-badge')).textContent).toBe(
      'Cụm rạp: Aura Làng Đại Học',
    );
    expect(screen.queryByText('Quản lý suất chiếu')).toBeNull();

    cleanup();
    setAuthenticatedSession('tok-mgr', makeUser('manager'));
    renderAtPath('/manager/reports');
    expect(await screen.findByRole('heading', { name: 'Báo cáo cụm rạp' })).toBeTruthy();
    expect(screen.getByText('manager')).toBeTruthy();
    expect(screen.getAllByText('Soát vé QR').length).toBeGreaterThan(0);
    expect(screen.queryByText('Người dùng & Phân quyền')).toBeNull();

    cleanup();
    setAuthenticatedSession('tok-admin', makeUser('admin'));
    // the rooms page reads a cinema object and a screens list, not the cinema list mocked above
    vi.mocked(apiClient.get).mockImplementation(
      async (path: string) =>
        (path.endsWith('/screens')
          ? []
          : { id: 'c-1', name: 'Aura Làng Đại Học', address: '' }) as never,
    );
    renderAtPath('/admin/cinemas/c-1/rooms');
    expect(await screen.findByRole('heading', { name: 'Phòng chiếu & Sơ đồ ghế' })).toBeTruthy();
    expect(screen.getByText('admin')).toBeTruthy();
    expect(screen.getAllByText('Phạm vi: Toàn chuỗi rạp').length).toBeGreaterThan(0);
  });

  it('loads real UsersPage on /admin/users for admin, rejects manager with 403, and resolves assigned cinema scope for staff', async () => {
    const ASSIGNED_CINEMA_ID = '33333333-3333-4333-8333-333333333333';
    vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/users')) {
        return {
          data: [],
          pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 0 },
        };
      }
      if (path === `/cinemas/${ASSIGNED_CINEMA_ID}`) {
        return { id: ASSIGNED_CINEMA_ID, name: 'Aura Tân Phú' };
      }
      if (path.startsWith('/cinemas')) {
        return {
          data: [{ id: ASSIGNED_CINEMA_ID, name: 'Aura Tân Phú' }],
          pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
        };
      }
      return [];
    });

    setAuthenticatedSession('tok-admin', makeUser('admin'));
    renderAtPath('/admin/users');
    expect(await screen.findByRole('heading', { name: 'Quản lý người dùng' })).toBeTruthy();

    cleanup();
    setAuthenticatedSession('tok-mgr', makeUser('manager', ASSIGNED_CINEMA_ID));
    renderAtPath('/admin/users');
    expect(await screen.findByText('403')).toBeTruthy();

    cleanup();
    queryClient.clear();
    setAuthenticatedSession('tok-staff', makeUser('staff', ASSIGNED_CINEMA_ID));
    renderAtPath('/staff/check-in');
    await waitFor(() => {
      expect(screen.getByTestId('ops-scope-badge').textContent).toBe('Cụm rạp: Aura Tân Phú');
    });
  });

  it('redirects to login page after clicking Đăng xuất in OpsLayout', async () => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({} as never);
    setAuthenticatedSession('tok-admin', makeUser('admin'));
    const { memoryRouter } = renderAtPath('/admin');

    const logoutBtn = await screen.findByRole('button', { name: 'Đăng xuất' });
    fireEvent.click(logoutBtn);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith('/auth/logout', undefined, { skipRefresh: true });
      expect(memoryRouter.state.location.pathname).toBe('/');
      expect(memoryRouter.state.location.search).toBe('?auth=login');
    });
  });
});
