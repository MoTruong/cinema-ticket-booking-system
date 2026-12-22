// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useNavigate, useSearchParams } from 'react-router';
import { AdminTable, readTableQuery } from './AdminTable';

interface Order {
  code: string;
  movie: string;
  status: 'paid' | 'pending';
}

const ORDERS: Order[] = Array.from({ length: 12 }, (_, i) => ({
  code: `BK${String(i + 1).padStart(3, '0')}`,
  movie: i === 0 ? 'Dune' : `Phim ${i + 1}`,
  status: i % 2 === 0 ? 'paid' : 'pending',
}));

/** Stands in for a page + API: reads the URL, filters and slices like the server would. */
function Harness({ data = ORDERS, isLoading = false, isError = false }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { q, page, pageSize } = readTableQuery(params);
  const status = params.get('status');
  const matched = data.filter(
    (o) => o.movie.toLowerCase().includes(q.toLowerCase()) && (!status || o.status === status),
  );
  return (
    <>
      <AdminTable
        rows={matched.slice((page - 1) * pageSize, page * pageSize)}
        rowKey={(o) => o.code}
        columns={[
          { header: 'Mã', render: (o) => o.code },
          { header: 'Phim', render: (o) => o.movie },
        ]}
        total={matched.length}
        unit="đơn"
        isLoading={isLoading}
        isError={isError}
        search={{ placeholder: 'Tìm theo tên phim' }}
        selects={[
          {
            label: 'Trạng thái',
            param: 'status',
            options: [
              { label: 'Đã thanh toán', value: 'paid' },
              { label: 'Chờ thanh toán', value: 'pending' },
            ],
          },
        ]}
      />
      <output data-testid="search">{params.toString()}</output>
      <button onClick={() => navigate('/?q=dune')}>Đi tới tìm kiếm</button>
      <button onClick={() => navigate(-1)}>Quay lại</button>
      <button onClick={() => navigate(1)}>Tiến tới</button>
    </>
  );
}

function renderTable(url = '/', props: Parameters<typeof Harness>[0] = {}) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Harness {...props} />
    </MemoryRouter>,
  );
}

const bodyRows = () => screen.getAllByRole('row').slice(1); // drop header row
const urlParams = () => new URLSearchParams(screen.getByTestId('search').textContent ?? '');

describe('AdminTable', () => {
  afterEach(cleanup);

  it('shows the first page with a disabled Previous button', () => {
    renderTable();
    expect(bodyRows()).toHaveLength(5);
    expect(screen.getByText('Hiển thị 1–5 trên 12 đơn')).toBeTruthy();
    expect((screen.getByLabelText('Trang trước') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Trang sau') as HTMLButtonElement).disabled).toBe(false);
  });

  it('search narrows rows, writes ?q= and resets to page 1', async () => {
    renderTable('/?page=2');
    fireEvent.change(screen.getByLabelText('Tìm theo tên phim'), { target: { value: 'dune' } });

    expect(await screen.findByText('Hiển thị 1–1 trên 1 đơn')).toBeTruthy();
    expect(bodyRows()).toHaveLength(1);
    expect(urlParams().get('q')).toBe('dune');
    expect(urlParams().has('page')).toBe(false);
  });

  it('select filter narrows rows, writes the param and resets to page 1', () => {
    renderTable('/?page=2');
    fireEvent.change(screen.getByLabelText('Trạng thái'), { target: { value: 'paid' } });

    expect(urlParams().get('status')).toBe('paid');
    expect(urlParams().has('page')).toBe(false);
    expect(screen.getByText('Hiển thị 1–5 trên 6 đơn')).toBeTruthy();
    for (const row of bodyRows()) {
      expect(['BK001', 'BK003', 'BK005', 'BK007', 'BK009']).toContain(
        within(row).getAllByRole('cell')[0]?.textContent,
      );
    }
  });

  it('changing page size writes ?pageSize= and goes back to page 1', () => {
    renderTable('/?page=3');
    fireEvent.change(screen.getByLabelText('Số dòng mỗi trang'), { target: { value: '10' } });

    expect(urlParams().get('pageSize')).toBe('10');
    expect(urlParams().has('page')).toBe(false);
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText('Hiển thị 1–10 trên 12 đơn')).toBeTruthy();
  });

  it('Next and page buttons move through pages', () => {
    renderTable();
    fireEvent.click(screen.getByLabelText('Trang sau'));
    expect(urlParams().get('page')).toBe('2');
    expect(screen.getByRole('button', { current: 'page' }).textContent).toBe('2');

    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(screen.getByText('Hiển thị 11–12 trên 12 đơn')).toBeTruthy();
    expect((screen.getByLabelText('Trang sau') as HTMLButtonElement).disabled).toBe(true);
  });

  it('clamps a stale ?page= to the last page', () => {
    renderTable('/?page=99');
    expect(urlParams().get('page')).toBe('3');
    expect(bodyRows()).toHaveLength(2);
  });

  it('shows the empty state when nothing matches', () => {
    renderTable('/', { data: [] });
    expect(screen.getByText('Không có dữ liệu phù hợp.')).toBeTruthy();
    expect(screen.getByText('Không có đơn')).toBeTruthy();
  });

  it('shows loading and error states', () => {
    renderTable('/', { isLoading: true });
    expect(screen.getByText('Đang tải dữ liệu…')).toBeTruthy();
    cleanup();

    renderTable('/', { isError: true });
    expect(screen.getByRole('alert').textContent).toContain('Không thể tải dữ liệu');
  });

  it('table scrolls inside a keyboard-focusable region', () => {
    renderTable();
    const region = screen.getByRole('region', { name: 'Bảng đơn' });
    expect(region.tabIndex).toBe(0);
    expect(region.className).toContain('overflow-x-auto');
    region.focus();
    expect(document.activeElement).toBe(region);
    expect(within(region).getByRole('table')).toBeTruthy();
  });

  it('syncs search input and rows when navigating back and forward', () => {
    renderTable('/?q=phim');
    const search = screen.getByLabelText('Tìm theo tên phim') as HTMLInputElement;
    expect(search.value).toBe('phim');

    fireEvent.click(screen.getByText('Đi tới tìm kiếm'));
    expect(search.value).toBe('dune');
    expect(bodyRows()).toHaveLength(1);

    fireEvent.click(screen.getByText('Quay lại'));
    expect(search.value).toBe('phim');
    expect(bodyRows()).toHaveLength(5);

    fireEvent.click(screen.getByText('Tiến tới'));
    expect(search.value).toBe('dune');
  });
});
