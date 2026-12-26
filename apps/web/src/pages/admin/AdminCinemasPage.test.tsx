// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useSearchParams } from 'react-router';
import { apiClient } from '@/lib/api-client';
import { Component } from './AdminCinemasPage';

function Page() {
  const [params] = useSearchParams();
  return (
    <>
      <Component />
      <output data-testid="query">{params.toString()}</output>
    </>
  );
}

describe('AdminCinemasPage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('requests server-filtered rows and total, then resets page when the filter changes', async () => {
    const get = vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
      const query = new URL(path, 'http://localhost').searchParams;
      const filtered = query.get('isActive') === 'false';
      return {
        data: [
          {
            id: filtered ? 'closed' : 'open',
            name: filtered ? 'Rạp đóng' : 'Rạp mở',
            address: '1 Đường A',
            city: 'TP. Hồ Chí Minh',
            isActive: !filtered,
            createdAt: '2026-12-20T00:00:00.000Z',
          },
        ],
        pagination: {
          page: Number(query.get('page')),
          pageSize: Number(query.get('pageSize')),
          totalItems: filtered ? 1 : 8,
          totalPages: filtered ? 1 : 2,
        },
      } as never;
    });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/?q=rạp&page=2']}>
          <Page />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Rạp mở')).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/cinemas?page=2&pageSize=5&q=r%E1%BA%A1p');
    expect(screen.getByText('Hiển thị 6–8 trên 8 cụm rạp')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'false' } });
    expect(await screen.findByText('Rạp đóng')).toBeTruthy();
    expect(get).toHaveBeenLastCalledWith('/cinemas?page=1&pageSize=5&q=r%E1%BA%A1p&isActive=false');
    expect(screen.getByText('Hiển thị 1–1 trên 1 cụm rạp')).toBeTruthy();
    expect(screen.getByTestId('query').textContent).not.toContain('page=');
  });

  it('locks the ward select until a province is chosen, then folds the ward into address', async () => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: [],
      pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 0 },
    } as never);
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({} as never);
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async (url) =>
        new Response(
          JSON.stringify(
            String(url).endsWith('/p/')
              ? [{ code: 79, name: 'Thành phố Hồ Chí Minh' }]
              : { wards: [{ code: 26743, name: 'Phường Bến Thành' }] },
          ),
        ),
    );

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <Component />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Thêm cụm rạp' }));
    const ward = screen.getByLabelText(/Phường\/Xã/) as HTMLSelectElement;
    expect(ward.disabled).toBe(true);

    fireEvent.change(
      await screen
        .findByRole('option', { name: 'TP. Hồ Chí Minh' })
        .then((o) => o.closest('select')!),
      { target: { value: '79' } },
    );
    await screen.findByRole('option', { name: 'Phường Bến Thành' });
    expect(ward.disabled).toBe(false);

    fireEvent.change(ward, { target: { value: 'Phường Bến Thành' } });
    fireEvent.change(screen.getByLabelText(/Tên cụm rạp/), { target: { value: 'Aura Lê Lợi' } });
    fireEvent.change(screen.getByLabelText(/Số nhà, tên đường/), {
      target: { value: '26 Lê Lợi' },
    });
    fireEvent.submit(ward.form!);

    await vi.waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        '/cinemas',
        expect.objectContaining({
          slug: 'aura-le-loi',
          address: '26 Lê Lợi, Phường Bến Thành',
          city: 'TP. Hồ Chí Minh',
        }),
      ),
    );
  });
});
