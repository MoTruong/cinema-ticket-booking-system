// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoldTimerCard } from './HoldTimerCard';

afterEach(cleanup);

describe('HoldTimerCard', () => {
  it('opens the expired dialog only once the hold has run out', () => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    const at = (ms: number) => new Date(Date.now() + ms).toISOString();

    const { rerender } = render(
      <MemoryRouter>
        <HoldTimerCard expiresAt={at(60_000)} />
      </MemoryRouter>,
    );
    expect(HTMLDialogElement.prototype.showModal).not.toHaveBeenCalled();

    rerender(
      <MemoryRouter>
        <HoldTimerCard expiresAt={at(-1_000)} />
      </MemoryRouter>,
    );
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Chọn lại ghế', hidden: true })).toBeTruthy();
  });
});
