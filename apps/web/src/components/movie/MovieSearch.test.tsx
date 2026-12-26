// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogMovie } from '@/data/catalog.mock';
import { MovieSearch } from './MovieSearch';

afterEach(() => {
  cleanup();
});

const SAMPLE_MOVIE: CatalogMovie = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Con Mắt Thứ Ba',
  synopsis: null,
  durationMinutes: 124,
  releaseDate: '2026-12-05',
  ageRating: 'T18',
  subtitle: null,
  director: null,
  castMembers: null,
  posterUrl: null,
  status: 'now_showing',
  genres: [],
};

describe('MovieSearch', () => {
  it('defers onValueChange during IME composition until compositionend', () => {
    const onValueChange = vi.fn();
    render(
      <MovieSearch value="" onValueChange={onValueChange} suggestions={[]} onPick={vi.fn()} />,
    );

    const input = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'con maw' } });
    expect(input.value).toBe('con maw');
    expect(onValueChange).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input, {
      currentTarget: { value: 'con mắt' },
      target: { value: 'con mắt' },
    });
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith('con mắt');
  });

  it('ignores Enter during IME composition and submits after compositionend', () => {
    const onSubmit = vi.fn();
    render(
      <MovieSearch
        value=""
        onValueChange={vi.fn()}
        suggestions={[SAMPLE_MOVIE]}
        onPick={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const input = screen.getByRole('combobox');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'con mắt' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input, {
      currentTarget: { value: 'con mắt' },
      target: { value: 'con mắt' },
    });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledWith('con mắt');
  });

  it('syncs external value changes when not composing', () => {
    const { rerender } = render(
      <MovieSearch
        value="con mat thu"
        onValueChange={vi.fn()}
        suggestions={[SAMPLE_MOVIE]}
        onPick={vi.fn()}
      />,
    );

    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.value).toBe('con mat thu');

    rerender(<MovieSearch value="" onValueChange={vi.fn()} suggestions={[]} onPick={vi.fn()} />);
    expect(input.value).toBe('');
  });
});
