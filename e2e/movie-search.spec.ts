import { expect, test } from '@playwright/test';

const TARGET_TITLE = 'Con Mắt Thứ Ba';

test.describe('Movie search with Vietnamese diacritics and accentless input', () => {
  test('returns consistent suggestions and movie results across TC01-TC12', async ({ page }) => {
    await page.goto('/movies');
    const searchInput = page.getByRole('combobox', { name: 'Tìm phim' });
    await expect(searchInput).toBeVisible();

    const positiveQueries = [
      'con mat thu', // TC01
      'con mắt thứ', // TC02
      'CON MAT THU', // TC03
      'Con Mắt Thứ Ba', // TC04
      'con m', // TC05
      'mat thu ba', // TC06
      'con mat thu ba', // TC07
      '  con   mat   thu  ', // TC08
    ];

    for (const q of positiveQueries) {
      await searchInput.fill(q);
      const listbox = page.getByRole('listbox', { name: 'Gợi ý phim' });
      await expect(listbox).toBeVisible();
      await expect(listbox.getByRole('option', { name: new RegExp(TARGET_TITLE) })).toBeVisible();

      await expect(page.getByRole('heading', { name: TARGET_TITLE })).toBeVisible();
    }

    // TC09: Non-matching query shows empty state
    await searchInput.fill('xyz123abc');
    await expect(page.getByText('Không tìm thấy phim phù hợp.').first()).toBeVisible();

    // TC10: Empty query restores default catalog
    await searchInput.fill('');
    await expect(page.getByRole('heading', { name: TARGET_TITLE })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Đêm Trăng Cuối' })).toBeVisible();

    // TC11: Rapid typing resolves to the final keyword
    await searchInput.pressSequentially('con mat thu', { delay: 20 });
    const listbox = page.getByRole('listbox', { name: 'Gợi ý phim' });
    await expect(listbox.getByRole('option', { name: new RegExp(TARGET_TITLE) })).toBeVisible();
    await expect(page.getByRole('heading', { name: TARGET_TITLE })).toBeVisible();

    // TC12: IME composition flow (Telex/VNI style)
    await searchInput.fill('');
    await searchInput.dispatchEvent('compositionstart');
    await searchInput.fill('con mawts thws');
    await searchInput.fill('con mắt thứ');
    await searchInput.dispatchEvent('compositionend');
    await expect(listbox.getByRole('option', { name: new RegExp(TARGET_TITLE) })).toBeVisible();
    await expect(page.getByRole('heading', { name: TARGET_TITLE })).toBeVisible();

    // đ / Đ search
    await searchInput.fill('dem trang cuoi');
    await expect(listbox.getByRole('option', { name: /Đêm Trăng Cuối/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Đêm Trăng Cuối' })).toBeVisible();
  });
});
