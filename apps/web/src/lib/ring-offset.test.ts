import { describe, expect, it } from 'vitest';
import { ringOffset } from './ring-offset';

describe('ringOffset', () => {
  it('goes the short way round in both directions', () => {
    expect(ringOffset(1, 0, 8)).toBe(1);
    expect(ringOffset(7, 0, 8)).toBe(-1);
    expect(ringOffset(0, 7, 8)).toBe(1);
  });

  it('handles fractional drag positions', () => {
    expect(ringOffset(0, 0.25, 8)).toBe(-0.25);
    expect(ringOffset(1, -0.5, 8)).toBe(1.5);
    expect(ringOffset(7, 7.6, 8)).toBeCloseTo(-0.6);
  });

  it('handles half-ring tie and small ring sizes', () => {
    expect(ringOffset(4, 0, 8)).toBe(4);
    expect(ringOffset(0, 0, 1)).toBe(0);
    expect(ringOffset(1, 0, 2)).toBe(1);
    expect(ringOffset(0, 0.25, 2)).toBe(-0.25);
  });
});
