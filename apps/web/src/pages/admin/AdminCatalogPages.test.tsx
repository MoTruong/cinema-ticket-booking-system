// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BOOKING_QUERY_KEYS } from '@/hooks/use-booking';
import { CATALOG_QUERY_KEYS } from '@/hooks/use-catalog';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { Component as AdminCombosPage } from './AdminCombosPage';
import { Component as AdminGenresPage } from './AdminGenresPage';
import { Component as AdminMoviesPage } from './AdminMoviesPage';
import { Component as AdminPricingPage } from './AdminPricingPage';

beforeAll(() => {
  // jsdom does not implement HTMLDialogElement.showModal / close
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

function renderPage(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Admin catalog pages & shared form', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows inline field validation errors and reloads genres after creating one', async () => {
    let genres = [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Hành động', slug: 'hanh-dong' },
    ];

    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path === '/genres') return { data: genres } as never;
      throw new Error(`Unexpected GET ${path}`);
    });
    const post = vi.spyOn(apiClient, 'post').mockImplementation(async (path, body) => {
      expect(path).toBe('/genres');
      const next = {
        id: '22222222-2222-4222-8222-222222222222',
        ...(body as { name: string; slug: string }),
      };
      genres = [...genres, next];
      return next as never;
    });

    renderPage(<AdminGenresPage />);
    expect(await screen.findByText('Hành động')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm thể loại' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: 'Tạo thể loại' }));

    // Client-side Zod validation renders inline field errors and skips POST
    await waitFor(() => expect(document.querySelector('[aria-invalid="true"]')).toBeTruthy());
    expect(post).not.toHaveBeenCalled();

    fireEvent.change(dialog.getByLabelText(/Tên thể loại/i), {
      target: { value: 'Tài liệu' },
    });
    expect((dialog.getByLabelText(/Slug/i) as HTMLInputElement).value).toBe('tai-lieu');

    fireEvent.click(dialog.getByRole('button', { name: 'Tạo thể loại' }));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/genres', { name: 'Tài liệu', slug: 'tai-lieu' }),
    );
    expect(await screen.findByText('Tài liệu')).toBeTruthy();
  });

  it('maps 400 VALIDATION_ERROR details onto the matching field via applyApiFormErrors', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: [] } as never);
    // same envelope as parseWithSchema in services/api
    vi.spyOn(apiClient, 'post').mockRejectedValue(
      new ApiClientError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
        { path: 'slug', message: 'Slug đã tồn tại trên hệ thống' },
      ]),
    );

    renderPage(<AdminGenresPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm thể loại' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText(/Tên thể loại/i), { target: { value: 'Kinh dị' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Tạo thể loại' }));

    const fieldError = await dialog.findByText('Slug đã tồn tại trên hệ thống');
    const slugInput = dialog.getByLabelText(/Slug/i);
    expect(slugInput.getAttribute('aria-invalid')).toBe('true');
    expect(slugInput.getAttribute('aria-describedby')).toContain(fieldError.id);
    expect(dialog.getByLabelText(/Tên thể loại/i).getAttribute('aria-invalid')).toBeNull();
    expect(dialog.getByText('Dữ liệu không hợp lệ')).toBeTruthy();
  });

  it('supports editing an existing movie with PATCH /movies/:movieId and refreshing list', async () => {
    const genreId = '11111111-1111-4111-8111-111111111111';
    const movieId = '33333333-3333-4333-8333-333333333333';
    let title = 'Dune 2';

    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path === '/genres')
        return { data: [{ id: genreId, name: 'Sci-Fi', slug: 'sci-fi' }] } as never;
      if (path.startsWith('/movies')) {
        return {
          data: [
            {
              id: movieId,
              title,
              slug: 'dune-2',
              synopsis: null,
              durationMinutes: 166,
              releaseDate: '2026-12-25',
              endDate: null,
              ageRating: 'T13',
              language: 'English',
              subtitle: 'Vietnamese',
              director: null,
              castMembers: null,
              posterUrl: null,
              trailerUrl: null,
              status: 'now_showing',
              genres: [{ id: genreId, name: 'Sci-Fi', slug: 'sci-fi' }],
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
          pagination: { page: 1, pageSize: 5, totalItems: 1, totalPages: 1 },
        } as never;
      }
      throw new Error(`Unexpected GET ${path}`);
    });

    const patch = vi.spyOn(apiClient, 'patch').mockImplementation(async (path, body) => {
      expect(path).toBe(`/movies/${movieId}`);
      title = (body as { title: string }).title;
      return { id: movieId, title } as never;
    });

    renderPage(<AdminMoviesPage />);
    expect(await screen.findByText('Dune 2')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const dialog = within(screen.getByRole('dialog'));
    const titleInput = dialog.getByLabelText(/Tên phim/i);
    fireEvent.change(titleInput, { target: { value: 'Dune: Part Two' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Dune: Part Two')).toBeTruthy();
  });

  it('creates a pricing rule and a combo item through the shared dialog', async () => {
    const cinemaId = '44444444-4444-4444-8444-444444444444';
    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path.startsWith('/cinemas')) {
        return {
          data: [{ id: cinemaId, name: 'Aura Q1' }],
          pagination: { totalItems: 1 },
        } as never;
      }
      if (path.startsWith('/pricing-rules')) return { data: [] } as never;
      if (path.startsWith('/concessions')) return { data: [] } as never;
      throw new Error(`Unexpected GET ${path}`);
    });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ id: 'created' } as never);

    renderPage(<AdminPricingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm bảng giá' }));
    const pricingDialog = within(screen.getByRole('dialog'));
    fireEvent.change(pricingDialog.getByLabelText(/Tên quy tắc giá/i), {
      target: { value: '2D VIP Cuối tuần' },
    });
    fireEvent.change(pricingDialog.getByLabelText(/Loại ghế/i), { target: { value: 'vip' } });
    fireEvent.change(pricingDialog.getByLabelText(/Giá vé/i), { target: { value: '125000' } });
    fireEvent.click(pricingDialog.getByRole('button', { name: 'Tạo bảng giá' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/pricing-rules',
        expect.objectContaining({
          name: '2D VIP Cuối tuần',
          seatType: 'vip',
          priceVnd: 125000,
        }),
      ),
    );

    cleanup();

    renderPage(<AdminCombosPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm combo' }));
    const comboDialog = within(screen.getByRole('dialog'));
    fireEvent.change(comboDialog.getByLabelText(/Tên combo/i), {
      target: { value: 'Combo Đôi' },
    });
    fireEvent.change(comboDialog.getByLabelText(/Giá bán/i), { target: { value: '110000' } });
    fireEvent.click(comboDialog.getByRole('button', { name: 'Tạo combo' }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/concessions',
        expect.objectContaining({
          name: 'Combo Đôi',
          priceVnd: 110000,
        }),
      ),
    );
  });

  it('invalidates cached public movie and concession queries after admin mutations', async () => {
    const genreId = '11111111-1111-4111-8111-111111111111';
    const movieId = '33333333-3333-4333-8333-333333333333';
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const moviesKey = CATALOG_QUERY_KEYS.movies({ limit: 100 });
    const movieDetailKey = CATALOG_QUERY_KEYS.movieDetail(movieId);
    const concessionsKey = BOOKING_QUERY_KEYS.concessions();

    client.setQueryData(moviesKey, { items: [], total: 0 });
    client.setQueryData(movieDetailKey, { id: movieId, title: 'Dune 2' });
    client.setQueryData(concessionsKey, []);

    vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      if (path === '/genres')
        return { data: [{ id: genreId, name: 'Sci-Fi', slug: 'sci-fi' }] } as never;
      if (path.startsWith('/movies')) {
        return {
          data: [
            {
              id: movieId,
              title: 'Dune 2',
              slug: 'dune-2',
              synopsis: null,
              durationMinutes: 166,
              releaseDate: '2026-12-25',
              endDate: null,
              ageRating: 'T13',
              language: 'English',
              subtitle: 'Vietnamese',
              director: null,
              castMembers: null,
              posterUrl: null,
              trailerUrl: null,
              status: 'now_showing',
              genres: [{ id: genreId, name: 'Sci-Fi', slug: 'sci-fi' }],
              createdAt: '2026-12-20T00:00:00.000Z',
              updatedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
          pagination: { page: 1, pageSize: 5, totalItems: 1, totalPages: 1 },
        } as never;
      }
      if (path.startsWith('/cinemas')) {
        return { data: [], pagination: { totalItems: 0 } } as never;
      }
      if (path.startsWith('/concessions')) return { data: [] } as never;
      throw new Error(`Unexpected GET ${path}`);
    });
    vi.spyOn(apiClient, 'patch').mockResolvedValue({
      id: movieId,
      title: 'Dune: Part Two',
    } as never);
    vi.spyOn(apiClient, 'post').mockResolvedValue({ id: 'created-combo' } as never);

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AdminMoviesPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Dune 2')).toBeTruthy();
    expect(client.getQueryState(moviesKey)?.isInvalidated).toBe(false);
    expect(client.getQueryState(movieDetailKey)?.isInvalidated).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    const movieDialog = within(screen.getByRole('dialog'));
    fireEvent.change(movieDialog.getByLabelText(/Tên phim/i), {
      target: { value: 'Dune: Part Two' },
    });
    fireEvent.click(movieDialog.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(client.getQueryState(moviesKey)?.isInvalidated).toBe(true);
      expect(client.getQueryState(movieDetailKey)?.isInvalidated).toBe(true);
    });

    cleanup();

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AdminCombosPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Thêm combo' }));
    expect(client.getQueryState(concessionsKey)?.isInvalidated).toBe(false);

    const comboDialog = within(screen.getByRole('dialog'));
    fireEvent.change(comboDialog.getByLabelText(/Tên combo/i), {
      target: { value: 'Combo L1' },
    });
    fireEvent.change(comboDialog.getByLabelText(/Giá bán/i), { target: { value: '99000' } });
    fireEvent.click(comboDialog.getByRole('button', { name: 'Tạo combo' }));

    await waitFor(() => {
      expect(client.getQueryState(concessionsKey)?.isInvalidated).toBe(true);
    });
  });
});
