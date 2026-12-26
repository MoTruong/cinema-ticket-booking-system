import { describe, expect, it } from 'vitest';
import { escapeLikePattern, normalizeVietnameseSearch } from '../src/lib/sql.js';

describe('Vietnamese search normalization & SQL LIKE helpers', () => {
  it('normalizes unaccented Vietnamese query', () => {
    expect(normalizeVietnameseSearch('con mat thu')).toBe('con mat thu');
  });

  it('normalizes NFC accented Vietnamese query', () => {
    expect(normalizeVietnameseSearch('con mắt thứ')).toBe('con mat thu');
  });

  it('normalizes NFD decomposed Vietnamese query', () => {
    const nfd = 'con mắt thứ'.normalize('NFD');
    expect(normalizeVietnameseSearch(nfd)).toBe('con mat thu');
  });

  it('folds uppercase and mixed-case Vietnamese characters', () => {
    expect(normalizeVietnameseSearch('CON MAT THU')).toBe('con mat thu');
    expect(normalizeVietnameseSearch('Con Mắt Thứ Ba')).toBe('con mat thu ba');
  });

  it('converts both lowercase đ and uppercase Đ to d', () => {
    expect(normalizeVietnameseSearch('Đêm Trăng Cuối')).toBe('dem trang cuoi');
    expect(normalizeVietnameseSearch('đêm trăng cuối')).toBe('dem trang cuoi');
    expect(normalizeVietnameseSearch('Mèo Mây Đi Lạc')).toBe('meo may di lac');
  });

  it('collapses extra leading, trailing, and internal whitespace', () => {
    expect(normalizeVietnameseSearch('   con   mat   thu   ')).toBe('con mat thu');
  });

  it('returns empty string for whitespace-only or standalone combining marks', () => {
    expect(normalizeVietnameseSearch('   \t\n  ')).toBe('');
    expect(normalizeVietnameseSearch('\u0300\u0301\u0309')).toBe('');
  });

  it('escapes SQL LIKE/ILIKE wildcards without altering normalized text', () => {
    expect(escapeLikePattern('100%_\\test')).toBe('100\\%\\_\\\\test');
  });
});
