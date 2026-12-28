// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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

  it('keeps sliding forward past the last banner, then snaps to the first without animating back', () => {
    const [a, b] = [MOVIES[0]!, MOVIES[1]!];
    renderHome({ nowShowing: [a, b] });
    const track = screen.getByRole('group', { name: `1 / 2: ${a.title}` }).parentElement!;
    const banner = within(track.parentElement!);
    const next = banner.getByRole('button', { name: 'Phim tiếp theo' });

    fireEvent.click(next);
    fireEvent.click(next);
    // moved onto the clone of the first banner (track = [clone b, a, b, clone a])
    expect(track.style.transform).toBe('translateX(-300%)');

    fireEvent.transitionEnd(track);
    expect(track.style.transform).toBe('translateX(-100%)');
    expect(
      banner.getByRole('button', { name: `Xem phim 1: ${a.title}` }).getAttribute('aria-current'),
    ).toBe('true');
  });
});
