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
});
