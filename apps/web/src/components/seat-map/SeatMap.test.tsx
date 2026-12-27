// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatMap, type SeatRow } from './SeatMap';

const rows: SeatRow[] = [
  {
    letter: 'A',
    type: 'standard',
    seats: [
      { id: 'A2', col: 2, status: 'available' },
      { id: 'A1', col: 1, status: 'available' },
    ],
  },
  {
    letter: 'B',
    type: 'vip',
    seats: [
      { id: 'B2', col: 2, status: 'sold' },
      { id: 'B1', col: 1, status: 'available' },
    ],
  },
  { letter: 'C', type: 'couple', couples: [{ id: 'C1-2', status: 'available' }] },
];

const prices = { standard: 55000, vip: 65000, couple: 115000 };

function renderMap(selected: string[] = []) {
  const onToggle = vi.fn();
  render(
    <SeatMap rows={rows} prices={prices} selectedSeats={new Set(selected)} onToggle={onToggle} />,
  );
  return onToggle;
}

const seat = (name: RegExp) => screen.getByRole('button', { name });
const plain = (s: string | null) => s?.replace(/\u00a0/g, ' ');

afterEach(cleanup);

describe('SeatMap', () => {
  it('labels seats with code, type and price for screen readers', () => {
    renderMap();
    expect(plain(seat(/^Ghế A1,/).getAttribute('aria-label'))).toBe('Ghế A1, Thường, 55.000 ₫');
    expect(plain(seat(/^Ghế B2,/).getAttribute('aria-label'))).toBe(
      'Ghế B2, VIP, 65.000 ₫, đã bán',
    );
  });

  it('calls onToggle with the seat id and reflects selection', () => {
    const onToggle = renderMap(['A1']);
    fireEvent.click(seat(/^Ghế A2,/));
    expect(onToggle).toHaveBeenCalledWith('A2');
    expect(seat(/^Ghế A1,/).getAttribute('aria-pressed')).toBe('true');
    expect(seat(/^Ghế A2,/).getAttribute('aria-pressed')).toBe('false');
  });

  it('does not toggle sold seats but keeps them focusable', () => {
    const onToggle = renderMap();
    const sold = seat(/^Ghế B2,/);
    fireEvent.click(sold);
    expect(onToggle).not.toHaveBeenCalled();
    expect(sold.getAttribute('aria-disabled')).toBe('true');
    expect(sold.hasAttribute('disabled')).toBe(false);
    expect(screen.getByRole('status').textContent).toBe(
      'Ghế B2 đã có người mua. Vui lòng chọn ghế khác.',
    );
    fireEvent.click(seat(/^Ghế B1,/));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shows the running subtotal of selected seats', () => {
    renderMap(['A1', 'C1-2']);
    expect(plain(screen.getByText(/170\.000/).textContent)).toBe('170.000 ₫');
  });

  it('puts only one seat in the Tab order (roving tabindex)', () => {
    renderMap();
    const tabbable = screen.getAllByRole('button').filter((b) => b.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toBe(seat(/^Ghế A2,/));
  });

  it('moves focus with arrow keys, Home and End', () => {
    renderMap();
    const a2 = seat(/^Ghế A2,/);
    a2.focus();

    fireEvent.keyDown(a2, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(seat(/^Ghế A1,/));
    expect(seat(/^Ghế A1,/).tabIndex).toBe(0);
    expect(a2.tabIndex).toBe(-1);

    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(a2);

    fireEvent.keyDown(a2, { key: 'ArrowDown' });
    expect(document.activeElement?.closest('[data-seat-row]')).toBe(
      seat(/^Ghế B2,/).closest('[data-seat-row]'),
    );

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(seat(/^Ghế C1-2,/));

    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(seat(/^Ghế C1-2,/));
  });

  it('gives decorative seat images an empty alt', () => {
    const { container } = render(
      <SeatMap rows={rows} prices={prices} selectedSeats={new Set()} onToggle={() => {}} />,
    );
    const imgs = container.querySelectorAll('img');
    expect(imgs.length).toBeGreaterThan(0);
    imgs.forEach((img) => expect(img.getAttribute('alt')).toBe(''));
  });

  it('toggles VIP and couple seats', () => {
    const onToggle = renderMap();
    fireEvent.click(seat(/^Ghế B1,/));
    expect(onToggle).toHaveBeenCalledWith('B1');

    fireEvent.click(seat(/^Ghế C1-2,/));
    expect(onToggle).toHaveBeenCalledWith('C1-2');
  });

  it('keeps the aisle in a couple row unless it is the last row', () => {
    const couples = (l: string) =>
      ['P1', 'P2'].map((p) => ({ id: `${l}-${p}`, status: 'available' as const }));
    render(
      <SeatMap
        rows={[
          { letter: 'A', type: 'couple', couples: couples('A') },
          { letter: 'B', type: 'couple', couples: couples('B') },
        ]}
        prices={prices}
        selectedSeats={new Set()}
        onToggle={() => {}}
      />,
    );
    const groupsOf = (id: string) =>
      seat(new RegExp(`^Ghế ${id},`))
        .closest('[data-seat-row]')!
        .querySelectorAll(':scope > div');
    expect(groupsOf('A-P1')).toHaveLength(3); // left, aisle, right
    expect(groupsOf('B-P1')).toHaveLength(1); // back row stays centred
  });

  it('moves focus back with ArrowLeft and ArrowUp', () => {
    renderMap();
    const a1 = seat(/^Ghế A1,/);
    a1.focus();

    fireEvent.keyDown(a1, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(seat(/^Ghế A2,/));

    const b1 = seat(/^Ghế B1,/);
    b1.focus();
    fireEvent.keyDown(b1, { key: 'ArrowUp' });
    expect(document.activeElement?.closest('[data-seat-row]')).toBe(
      seat(/^Ghế A1,/).closest('[data-seat-row]'),
    );
  });
});
