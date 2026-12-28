// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { MOVIES } from '@/data/catalog.mock';
import { HomeView } from './HomeView';

afterEach(cleanup);

const renderHome = (props: Partial<Parameters<typeof HomeView>[0]> = {}) =>
  render(
    <MemoryRouter>
      <HomeView nowShowing={[]} comingSoon={[]} promotions={[]} {...props} />
    </MemoryRouter>,
  );

describe('HomeView', () => {
  it('holds the banner and list space with placeholders while movies load', () => {
    renderHome({ loading: { now_showing: true, coming_soon: true } });

    expect(screen.getByRole('status', { name: 'Đang tải phim nổi bật' })).toBeTruthy();
    expect(screen.getByRole('status', { name: 'Đang tải danh sách phim' })).toBeTruthy();
    expect(screen.queryByText('Chưa có phim.')).toBeNull();
  });

  it('says there are no movies only once loading finished empty', () => {
    renderHome();

    expect(screen.getByText('Chưa có phim.')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('links "Đặt vé ngay" to the featured movie, not the generic showtimes page', () => {
    const movie = MOVIES[0]!;
    renderHome({ nowShowing: [movie] });

    const link = screen.getByRole('link', { name: 'Đặt vé ngay' });
    expect(link.getAttribute('href')).toBe(`/movies/${movie.id}`);
  });
});
