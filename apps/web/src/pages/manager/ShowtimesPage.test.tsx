// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/auth-context';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { resetAuthSessionForTests, setAuthenticatedSession } from '@/lib/auth-session';
import type { AuthenticatedRole, AuthUser } from '@/lib/auth-types';
import { queryClient } from '@/lib/query-client';
import { Component as ManagerShowtimesPage } from './ShowtimesPage';

const CINEMA_ID = '22222222-2222-4222-8222-222222222222';
const MOVIE_ID = '33333333-3333-4333-8333-333333333333';
const SCREEN_ID = '44444444-4444-4444-8444-444444444444';
const SHOWTIME_ID = '55555555-5555-4555-8555-555555555555';

function makeUser(role: AuthenticatedRole): AuthUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: `${role}@cinema.local`,
    fullName: `Nhân sự ${role}`,
    phone: null,
    role,
    cinemaId: role === 'manager' ? CINEMA_ID : null,
    isEmailVerified: true,
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
}

function renderPage(initialUrl = '/manager/showtimes') {
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialUrl]}>
          <Routes>
            <Route path="/manager/showtimes" element={<ManagerShowtimesPage />} />
            <Route path="/admin/showtimes" element={<ManagerShowtimesPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Manager/Admin ShowtimesPage (S3-07)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetAuthSessionForTests();
    queryClient.clear();
    queryClient.setDefaultOptions({ queries: { retry: false } });
    // jsdom does not implement HTMLDialogElement.showModal/close natively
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

  it('scopes manager queries to assigned cinema and transitions draft -> on_sale', async () => {
    setAuthenticatedSession('tok-mgr', makeUser('manager'));

    const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
      if (path.startsWith('/cinemas?')) return { data: [], pagination: { totalItems: 0 } };
      if (path === '/cinemas') return [{ id: CINEMA_ID, name: 'Aura Làng Đại Học' }];
      if (path.startsWith('/showtimes')) {
        return {
          data: [
            {
              id: SHOWTIME_ID,
              movieId: MOVIE_ID,
              cinemaId: CINEMA_ID,
              screenId: SCREEN_ID,
              format: '2D',
              startsAt: '2026-12-25T12:00:00.000Z',
              endsAt: '2026-12-25T14:15:00.000Z',
              status: 'draft',
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
              movieTitle: 'Dune: Part Two',
              cinemaName: 'Aura Làng Đại Học',
              screenName: 'Phòng 01',
            },
          ],
          pagination: { page: 1, pageSize: 5, totalItems: 1, totalPages: 1 },
        };
      }
      return [];
    });

    const patchSpy = vi.spyOn(apiClient, 'patch').mockResolvedValue({
      id: SHOWTIME_ID,
      status: 'on_sale',
    });

    renderPage('/manager/showtimes');

    expect(await screen.findByText('Dune: Part Two')).toBeTruthy();
    expect(screen.getAllByText('Nháp').length).toBeGreaterThanOrEqual(2);

    // Manager query must include their assigned cinemaId
    expect(getSpy.mock.calls.some(([p]) => p.includes(`cinemaId=${CINEMA_ID}`))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Mở bán' }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledWith(`/showtimes/${SHOWTIME_ID}/status`, {
        status: 'on_sale',
      });
    });
  });

  it('shows overlap error in Vietnamese when admin submits conflicting showtime', async () => {
    setAuthenticatedSession('tok-adm', makeUser('admin'));

    vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
      if (path === '/cinemas') {
        return {
          data: [{ id: CINEMA_ID, name: 'Aura Làng Đại Học', address: 'HCM', city: 'HCM' }],
        };
      }
      if (path.startsWith('/movies')) {
        return {
          data: [
            { id: MOVIE_ID, title: 'Dune: Part Two', durationMinutes: 166, status: 'now_showing' },
          ],
          pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
        };
      }
      if (path === `/cinemas/${CINEMA_ID}/screens`) {
        return {
          data: [
            {
              id: SCREEN_ID,
              cinemaId: CINEMA_ID,
              name: 'Phòng 01',
              supportedFormats: ['2D', 'IMAX'],
              isActive: true,
            },
          ],
        };
      }
      if (path.startsWith('/showtimes')) {
        return { data: [], pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 1 } };
      }
      return [];
    });

    const postSpy = vi
      .spyOn(apiClient, 'post')
      .mockRejectedValue(
        new ApiClientError(409, 'SHOWTIME_OVERLAP', 'Showtime overlaps an existing screening'),
      );

    renderPage('/admin/showtimes');

    fireEvent.click(await screen.findByRole('button', { name: 'Tạo suất chiếu' }));
    expect(await screen.findByText('Tạo suất chiếu nháp')).toBeTruthy();

    await waitFor(() => {
      const screenSelect = screen.getByLabelText(/Phòng chiếu/) as HTMLSelectElement;
      expect(screenSelect.value).toBe(SCREEN_ID);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Tạo suất nháp' }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(
        '/showtimes',
        expect.objectContaining({
          cinemaId: CINEMA_ID,
          movieId: MOVIE_ID,
          screenId: SCREEN_ID,
        }),
      );
    });

    expect(
      await screen.findByText(
        'Khung giờ này bị trùng với một suất chiếu khác trên cùng phòng chiếu.',
      ),
    ).toBeTruthy();
  });

  it('shows error banner when status transition fails', async () => {
    setAuthenticatedSession('tok-mgr', makeUser('manager'));

    vi.spyOn(apiClient, 'get').mockImplementation(async (path: string) => {
      if (path === '/cinemas') return [{ id: CINEMA_ID, name: 'Aura Làng Đại Học' }];
      if (path.startsWith('/showtimes')) {
        return {
          data: [
            {
              id: SHOWTIME_ID,
              movieId: MOVIE_ID,
              cinemaId: CINEMA_ID,
              screenId: SCREEN_ID,
              format: '2D',
              startsAt: '2026-12-25T12:00:00.000Z',
              endsAt: '2026-12-25T14:15:00.000Z',
              status: 'on_sale',
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
              movieTitle: 'Dune: Part Two',
              cinemaName: 'Aura Làng Đại Học',
              screenName: 'Phòng 01',
            },
          ],
          pagination: { page: 1, pageSize: 5, totalItems: 1, totalPages: 1 },
        };
      }
      return [];
    });

    vi.spyOn(apiClient, 'patch').mockRejectedValue(
      new ApiClientError(400, 'INVALID_STATUS_TRANSITION', 'Invalid status transition'),
    );

    renderPage('/manager/showtimes');
    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu' }));

    expect(
      await screen.findByText('Không thể chuyển trạng thái suất chiếu theo bước này.'),
    ).toBeTruthy();
  });
});
