// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiClient } from '@/lib/api-client';
import { buildSeatLayout, SCREEN_COL_COUNT } from '@/lib/seat-layout';
import { Component } from './RoomsPage';

const existing = {
  id: 'screen-1',
  cinemaId: 'cinema-1',
  name: 'Phòng 01',
  supportedFormats: ['2D'],
  rowCount: 2,
  colCount: SCREEN_COL_COUNT,
  isActive: true,
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

function renderPage() {
  vi.spyOn(apiClient, 'get').mockImplementation(async (path) => {
    if (path === '/cinemas/cinema-1') return { id: 'cinema-1', name: 'Aura', address: 'HCM' };
    if (path === '/cinemas/cinema-1/screens') return { data: [existing] };
    if (path === '/screens/screen-1/seats') {
      return { rowCount: 2, data: buildSeatLayout(['vip', 'couple']) };
    }
    throw new Error(`Unexpected GET ${path}`);
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/admin/cinemas/cinema-1/rooms']}>
        <Routes>
          <Route path="/admin/cinemas/:cinemaId/rooms" element={<Component />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openCreate() {
  fireEvent.click(await screen.findByRole('button', { name: 'Thêm phòng chiếu' }));
  return within(screen.getByRole('dialog'));
}

describe('RoomsPage screen dialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('creates the screen, then saves its seat layout', async () => {
    renderPage();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ ...existing, id: 'new' });
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue({});
    const dialog = await openCreate();

    fireEvent.change(dialog.getByLabelText(/Tên phòng/), { target: { value: ' Phòng 04 ' } });
    fireEvent.change(dialog.getByLabelText(/Số hàng ghế/), { target: { value: '2' } });
    fireEvent.change(dialog.getByLabelText('Loại ghế hàng B'), { target: { value: 'vip' } });
    expect((dialog.getByLabelText('Loại ghế hàng B') as HTMLSelectElement).value).toBe('vip');
    expect(dialog.getByText(/Sức chứa: 24 ghế/)).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Tạo phòng' }));

    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith('/cinemas/cinema-1/screens', {
      name: 'Phòng 04',
      supportedFormats: ['2D'],
      rowCount: 2,
      colCount: SCREEN_COL_COUNT,
      isActive: true,
    });
    expect(put).toHaveBeenCalledWith('/screens/new/seats', {
      rowCount: 2,
      seats: buildSeatLayout(['standard', 'vip']),
    });
  });

  it('blocks submit when no format is checked', async () => {
    renderPage();
    const post = vi.spyOn(apiClient, 'post');
    const dialog = await openCreate();

    fireEvent.change(dialog.getByLabelText(/Tên phòng/), { target: { value: 'Phòng 04' } });
    fireEvent.click(dialog.getByLabelText('2D'));
    fireEvent.click(dialog.getByRole('button', { name: 'Tạo phòng' }));

    expect(await dialog.findByText('Chọn ít nhất một định dạng chiếu.')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('retries only the layout PUT after the screen was created', async () => {
    renderPage();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ ...existing, id: 'new' });
    const put = vi
      .spyOn(apiClient, 'put')
      .mockRejectedValueOnce(new ApiClientError(500, 'INTERNAL', 'Lỗi máy chủ.'))
      .mockResolvedValueOnce({});
    const dialog = await openCreate();

    fireEvent.change(dialog.getByLabelText(/Tên phòng/), { target: { value: 'Phòng 04' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Tạo phòng' }));
    expect(await dialog.findByText(/Đã tạo phòng nhưng chưa lưu được sơ đồ/)).toBeTruthy();

    fireEvent.click(dialog.getByRole('button', { name: 'Lưu sơ đồ' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
    expect(post).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenLastCalledWith('/screens/new/seats', expect.anything());
  });

  it('loads the current layout before replacing it, after confirmation', async () => {
    renderPage();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const put = vi.spyOn(apiClient, 'put').mockResolvedValue({});
    fireEvent.click(await screen.findByRole('button', { name: 'Thay sơ đồ' }));
    const dialog = within(screen.getByRole('dialog'));

    await waitFor(() =>
      expect((dialog.getByLabelText('Loại ghế hàng B') as HTMLSelectElement).value).toBe('couple'),
    );
    fireEvent.change(dialog.getByLabelText('Loại ghế hàng A'), { target: { value: 'standard' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Lưu sơ đồ' }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith('/screens/screen-1/seats', {
        rowCount: 2,
        seats: buildSeatLayout(['standard', 'couple']),
      }),
    );
  });
});
