import { expect, test } from '@playwright/test';
import {
  buildAdminSetupData,
  clickAdminNav,
  formatVndRegex,
  getDemoPassword,
  loginAdminViaUi,
  mockVietnamProvincesApi,
} from './fixtures/admin-setup.js';

test.describe('L1: Admin system setup via UI and customer verification', () => {
  test('admin sets up cinema, room with 3 seat types, genre, movie, pricing, combo, showtime and customer verifies live seat prices', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const data = buildAdminSetupData();
    const password = getDemoPassword();

    let cinemaId = '';
    let showtimeId = '';

    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();

    try {
      await mockVietnamProvincesApi(adminPage);
      await loginAdminViaUi(adminPage, password);

      // 1. Tạo cụm rạp mới qua UI + kiểm tra lỗi trùng slug
      await clickAdminNav(adminPage, 'Cụm rạp & Phòng');
      await expect(adminPage).toHaveURL(/\/admin\/cinemas$/);

      await adminPage.getByRole('button', { name: 'Thêm cụm rạp' }).click();
      let dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();

      await dialog.getByLabel(/Tên cụm rạp/).fill(data.cinemaName);
      await dialog.getByLabel(/Slug/).fill(data.cinemaSlug);

      const provinceSelect = dialog.getByLabel(/Tỉnh\/Thành phố/);
      await expect(provinceSelect).toBeEnabled();
      await provinceSelect.selectOption('79');

      const wardSelect = dialog.getByLabel(/Phường\/Xã/);
      await expect(wardSelect).toBeEnabled();
      await wardSelect.selectOption(data.cinemaWard);

      await dialog.getByLabel(/Số nhà, tên đường/).fill(data.cinemaStreet);
      await dialog.getByLabel(/Số điện thoại/).fill(data.cinemaPhone);

      const [createCinemaRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/cinemas',
        ),
        dialog.getByRole('button', { name: 'Tạo cụm rạp' }).click(),
      ]);
      expect(createCinemaRes.status()).toBe(201);
      cinemaId = ((await createCinemaRes.json()) as { id: string }).id;
      await expect(dialog).toBeHidden();

      await adminPage.getByRole('searchbox').fill(data.cinemaName);
      const cinemaRow = adminPage.getByRole('row', { name: new RegExp(data.cinemaName) });
      await expect(cinemaRow).toBeVisible();
      await expect(cinemaRow).toContainText(data.cinemaCity);
      await expect(cinemaRow).toContainText('Hoạt động');

      // Kiểm tra negative case: trùng slug
      await adminPage.getByRole('button', { name: 'Thêm cụm rạp' }).click();
      dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog.getByLabel(/Tên cụm rạp/).fill(`${data.cinemaName} Trùng`);
      await dialog.getByLabel(/Slug/).fill(data.cinemaSlug);
      await expect(dialog.getByLabel(/Tỉnh\/Thành phố/)).toBeEnabled();
      await dialog.getByLabel(/Tỉnh\/Thành phố/).selectOption('79');
      await expect(dialog.getByLabel(/Phường\/Xã/)).toBeEnabled();
      await dialog.getByLabel(/Phường\/Xã/).selectOption(data.cinemaWard);
      await dialog.getByLabel(/Số nhà, tên đường/).fill('456 Nguyễn Huệ');
      await dialog.getByRole('button', { name: 'Tạo cụm rạp' }).click();
      await expect(dialog.getByText('Slug này đã được cụm rạp khác sử dụng.')).toBeVisible();
      await dialog.getByRole('button', { name: 'Hủy' }).click();
      await expect(dialog).toBeHidden();

      // 2. Tạo phòng chiếu & sơ đồ 3 loại ghế (thường, VIP, đôi)
      await cinemaRow.getByRole('link', { name: 'Phòng & sơ đồ ghế' }).click();
      await expect(adminPage).toHaveURL(new RegExp(`/admin/cinemas/${cinemaId}/rooms$`));

      await adminPage.getByRole('button', { name: 'Thêm phòng chiếu' }).click();
      dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();

      await dialog.getByLabel(/Tên phòng/).fill(data.screenName);
      await dialog.getByRole('checkbox', { name: '2D', exact: true }).check();
      await dialog.getByLabel(/Số hàng ghế/).fill(String(data.rowTypes.length));

      const rowLabels = ['A', 'B', 'C', 'D'] as const;
      for (let i = 0; i < rowLabels.length; i += 1) {
        await dialog.getByLabel(`Loại ghế hàng ${rowLabels[i]}`).selectOption(data.rowTypes[i]!);
      }

      await expect(dialog.getByText('Sức chứa: 48 ghế · 4 hàng')).toBeVisible();
      await expect(dialog.getByText('Thường: 12')).toBeVisible();
      await expect(dialog.getByText('VIP: 24')).toBeVisible();
      await expect(dialog.getByText('Đôi: 12')).toBeVisible();

      const [createScreenRes, replaceSeatsRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === `/api/v1/cinemas/${cinemaId}/screens`,
        ),
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'PUT' &&
            /^\/api\/v1\/screens\/[^/]+\/seats$/.test(new URL(res.url()).pathname),
        ),
        dialog.getByRole('button', { name: 'Tạo phòng' }).click(),
      ]);
      expect(createScreenRes.status()).toBe(201);
      expect(replaceSeatsRes.status()).toBe(200);
      await expect(dialog).toBeHidden();

      const screenRow = adminPage.getByRole('row', { name: new RegExp(data.screenName) });
      await expect(screenRow).toBeVisible();
      await expect(screenRow).toContainText('2D');
      await expect(screenRow).toContainText('4 hàng × 12 ghế');
      await expect(screenRow).toContainText('Hoạt động');

      // 3. Tạo thể loại phim mới qua UI
      await clickAdminNav(adminPage, 'Thể loại phim');
      await expect(adminPage).toHaveURL(/\/admin\/genres$/);

      await adminPage.getByRole('button', { name: 'Thêm thể loại' }).click();
      dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog.getByLabel(/Tên thể loại/).fill(data.genreName);
      await dialog.getByLabel(/Slug/).fill(data.genreSlug);

      const [createGenreRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/genres',
        ),
        dialog.getByRole('button', { name: 'Tạo thể loại' }).click(),
      ]);
      expect(createGenreRes.status()).toBe(201);
      await expect(dialog).toBeHidden();

      await adminPage.getByRole('searchbox').fill(data.genreName);
      const genreRow = adminPage.getByRole('row', { name: new RegExp(data.genreName) });
      await expect(genreRow).toBeVisible();
      await expect(genreRow).toContainText(data.genreSlug);

      // 4. Tạo phim mới gắn thể loại vừa tạo
      await clickAdminNav(adminPage, 'Quản lý phim');
      await expect(adminPage).toHaveURL(/\/admin\/movies$/);

      await adminPage.getByRole('button', { name: 'Thêm phim' }).click();
      dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();

      const targetGenreLabel = dialog.locator('label', { hasText: data.genreName });
      await expect(targetGenreLabel).toBeVisible();

      await dialog.getByLabel(/Tên phim/).fill(data.movieTitle);
      await dialog.getByLabel(/Slug/).fill(data.movieSlug);
      await dialog.getByLabel(/Thời lượng/).fill(String(data.durationMinutes));
      await dialog.getByLabel(/Phân loại tuổi/).selectOption(data.ageRating);
      await dialog.getByLabel(/Ngày khởi chiếu/).fill(data.todayVnDate);
      await dialog.getByLabel(/Trạng thái/).selectOption('now_showing');
      await dialog.getByLabel(/Ngôn ngữ/).fill(data.language);
      await dialog.getByLabel(/Phụ đề/).fill(data.subtitle);
      await dialog.getByLabel(/Đạo diễn/).fill('Đạo diễn L1');
      await dialog.getByLabel(/Tóm tắt nội dung/).fill('Phim kiểm thử tự động luồng thiết lập L1');

      const preCheckedGenres = dialog.locator('label:has(input[type="checkbox"].sr-only:checked)');
      while ((await preCheckedGenres.count()) > 0) {
        await preCheckedGenres.first().click();
      }
      await targetGenreLabel.click();
      await expect(targetGenreLabel.locator('input[type="checkbox"]')).toBeChecked();

      const [createMovieRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/movies',
        ),
        dialog.getByRole('button', { name: 'Tạo phim' }).click(),
      ]);
      expect(createMovieRes.status()).toBe(201);
      await expect(dialog).toBeHidden();

      await adminPage.getByRole('searchbox').fill(data.movieTitle);
      const movieRow = adminPage.getByRole('row', { name: new RegExp(data.movieTitle) });
      await expect(movieRow).toBeVisible();
      await expect(movieRow).toContainText(data.genreName);
      await expect(movieRow).toContainText(`${data.durationMinutes} phút`);
      await expect(movieRow).toContainText('Đang chiếu');

      // 5. Cấu hình bảng giá riêng cho cụm rạp mới (3 loại ghế: Thường, VIP, Đôi)
      await clickAdminNav(adminPage, 'Bảng giá vé');
      await expect(adminPage).toHaveURL(/\/admin\/pricing$/);

      for (const rule of data.pricingRules) {
        await adminPage.getByRole('button', { name: 'Thêm bảng giá' }).click();
        dialog = adminPage.getByRole('dialog');
        await expect(dialog).toBeVisible();

        const cinemaScopeSelect = dialog.getByLabel(/Phạm vi cụm rạp/);
        await expect(cinemaScopeSelect.locator(`option[value="${cinemaId}"]`)).toBeAttached();

        await dialog.getByLabel(/Tên quy tắc giá/).fill(rule.name);
        await cinemaScopeSelect.selectOption(cinemaId);
        await dialog.getByLabel(/Định dạng chiếu/).selectOption('2D');
        await dialog.getByLabel(/Loại ghế/).selectOption(rule.seatType);
        await dialog.getByLabel(/Loại ngày/).selectOption(data.dayType);
        await dialog.getByLabel(/Khung giờ/).selectOption('evening');
        await dialog.getByLabel(/Giá vé/).fill(String(rule.priceVnd));
        await dialog.getByLabel(/Hiệu lực từ ngày/).fill(data.todayVnDate);
        await dialog.getByLabel(/Độ ưu tiên/).fill('50');
        await expect(dialog.getByLabel(/Kích hoạt ngay/)).toBeChecked();

        const [createPricingRes] = await Promise.all([
          adminPage.waitForResponse(
            (res) =>
              res.request().method() === 'POST' &&
              new URL(res.url()).pathname === '/api/v1/pricing-rules',
          ),
          dialog.getByRole('button', { name: 'Tạo bảng giá' }).click(),
        ]);
        expect(createPricingRes.status()).toBe(201);
        await expect(dialog).toBeHidden();
      }

      const pricingCinemaFilter = adminPage.getByLabel('Cụm rạp', { exact: true });
      await expect(pricingCinemaFilter.locator(`option[value="${cinemaId}"]`)).toBeAttached();
      await pricingCinemaFilter.selectOption(cinemaId);
      await adminPage.getByRole('searchbox').fill(data.suffix);
      for (const rule of data.pricingRules) {
        const ruleRow = adminPage.getByRole('row', { name: new RegExp(rule.name) });
        await expect(ruleRow).toBeVisible();
        await expect(ruleRow).toContainText(formatVndRegex(rule.priceVnd));
      }

      // 6. Tạo combo bắp nước riêng cho cụm rạp mới
      await clickAdminNav(adminPage, 'Combo bắp nước');
      await expect(adminPage).toHaveURL(/\/admin\/combos$/);

      await adminPage.getByRole('button', { name: 'Thêm combo' }).click();
      dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();

      const comboCinemaSelect = dialog.getByLabel(/Phạm vi cụm rạp/);
      await expect(comboCinemaSelect.locator(`option[value="${cinemaId}"]`)).toBeAttached();

      await dialog.getByLabel(/Tên combo/).fill(data.comboName);
      await comboCinemaSelect.selectOption(cinemaId);
      await dialog.getByLabel(/Giá bán/).fill(String(data.comboPriceVnd));
      await dialog.getByLabel(/Mô tả/).fill(data.comboDescription);
      await expect(dialog.getByLabel(/Đang mở bán/)).toBeChecked();

      const [createComboRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/concessions',
        ),
        dialog.getByRole('button', { name: 'Tạo combo' }).click(),
      ]);
      expect(createComboRes.status()).toBe(201);
      await expect(dialog).toBeHidden();

      await adminPage.getByRole('searchbox').fill(data.comboName);
      const comboRow = adminPage.getByRole('row', { name: new RegExp(data.comboName) });
      await expect(comboRow).toBeVisible();
      await expect(comboRow).toContainText(data.cinemaName);
      await expect(comboRow).toContainText(formatVndRegex(data.comboPriceVnd));
      await expect(comboRow).toContainText('Đang bán');

      // 7. Lập lịch suất chiếu & mở bán (draft -> on_sale)
      await clickAdminNav(adminPage, 'Suất chiếu hệ thống');
      await expect(adminPage).toHaveURL(/\/admin\/showtimes$/);

      await adminPage.getByRole('button', { name: 'Tạo suất chiếu' }).click();
      dialog = adminPage.getByRole('dialog');
      await expect(dialog).toBeVisible();

      const stCinemaSelect = dialog.getByLabel(/Cụm rạp/);
      await expect(stCinemaSelect.locator(`option[value="${cinemaId}"]`)).toBeAttached();
      await stCinemaSelect.selectOption(cinemaId);

      const stScreenSelect = dialog.getByLabel(/Phòng chiếu/);
      await expect(stScreenSelect).toBeEnabled();
      await expect(stScreenSelect.locator('option', { hasText: data.screenName })).toBeAttached();
      await stScreenSelect.selectOption({ label: data.screenName });

      const movieOptionLabel = `${data.movieTitle} (${data.durationMinutes} phút)`;
      const stMovieSelect = dialog.getByLabel(/Phim/);
      await expect(stMovieSelect.locator('option', { hasText: movieOptionLabel })).toBeAttached();
      await stMovieSelect.selectOption({ label: movieOptionLabel });

      await dialog.getByLabel(/Định dạng/).selectOption('2D');
      await dialog.getByLabel(/Ngày bắt đầu/).fill(data.targetDate);
      await dialog.getByLabel(/Giờ bắt đầu/).fill(data.startTime);

      await expect(dialog.getByLabel(/Ngày kết thúc/)).toHaveValue(data.targetDate);
      await expect(dialog.getByLabel(/Giờ kết thúc/)).toHaveValue(data.expectedEndTime);

      const [createShowtimeRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/showtimes',
        ),
        dialog.getByRole('button', { name: 'Tạo suất nháp' }).click(),
      ]);
      expect(createShowtimeRes.status()).toBe(201);
      showtimeId = ((await createShowtimeRes.json()) as { id: string }).id;
      await expect(dialog).toBeHidden();

      const stFilterCinema = adminPage.getByLabel('Cụm rạp', { exact: true });
      await expect(stFilterCinema.locator(`option[value="${cinemaId}"]`)).toBeAttached();
      await stFilterCinema.selectOption(cinemaId);
      await adminPage.getByLabel('Lọc theo ngày').fill(data.targetDate);

      const showtimeRow = adminPage.getByRole('row', { name: new RegExp(data.movieTitle) });
      await expect(showtimeRow).toBeVisible();
      await expect(showtimeRow).toContainText(data.screenName);
      await expect(showtimeRow).toContainText('2D');
      await expect(showtimeRow).toContainText(data.startTime);
      await expect(showtimeRow).toContainText('Nháp');

      const [publishRes] = await Promise.all([
        adminPage.waitForResponse(
          (res) =>
            res.request().method() === 'PATCH' &&
            new URL(res.url()).pathname === `/api/v1/showtimes/${showtimeId}/status`,
        ),
        showtimeRow.getByRole('button', { name: 'Mở bán' }).click(),
      ]);
      expect(publishRes.status()).toBe(200);
      await expect(showtimeRow).toContainText('Đang mở bán');
    } finally {
      await adminContext.close();
    }

    // 8. Phiên khách độc lập: kiểm tra lịch vừa tạo, sơ đồ 3 loại ghế, giá từng loại và combo
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();

    try {
      await guestPage.goto('/showtimes');

      const cinemaLink = guestPage.getByRole('link', {
        name: `Xem lịch chiếu ${data.cinemaName}`,
      });
      await expect(cinemaLink).toBeVisible();
      await cinemaLink.click();

      await expect(guestPage).toHaveURL(new RegExp(`/showtimes\\?cinemaId=${cinemaId}$`));
      // scoped to <main>: the site footer also lists every cinema by name
      await expect(guestPage.getByRole('main').getByText(data.cinemaName)).toBeVisible();

      await guestPage
        .getByRole('group', { name: 'Ngày chiếu' })
        .getByRole('button', { name: new RegExp(data.targetDayMonth) })
        .click();

      await expect(guestPage.getByRole('heading', { name: data.movieTitle })).toBeVisible();
      await expect(guestPage.getByText(data.genreName)).toBeVisible();

      const showtimeLink = guestPage.locator(`a[href="/booking/${showtimeId}/seats"]`);
      await expect(showtimeLink).toBeVisible();
      await expect(showtimeLink).toContainText(data.startTime);
      await expect(showtimeLink).toContainText(formatVndRegex(data.prices.minPriceVnd));
      await expect(showtimeLink).toHaveAttribute(
        'aria-label',
        new RegExp(
          `Đặt suất ${data.startTime} 2D, giá từ ${formatVndRegex(data.prices.minPriceVnd).source}`,
        ),
      );
      await showtimeLink.click();

      await expect(guestPage).toHaveURL(new RegExp(`/booking/${showtimeId}/seats$`));
      await expect(guestPage.locator('[data-seat-row]')).toHaveCount(data.rowTypes.length);

      // Đối chiếu giá từng loại ghế (Thường, VIP, Đôi) trên chú thích và từng nút ghế
      await expect(guestPage.getByText(formatVndRegex(data.prices.standard)).first()).toBeVisible();
      await expect(guestPage.getByText(formatVndRegex(data.prices.vip)).first()).toBeVisible();
      await expect(
        guestPage.getByText(formatVndRegex(data.prices.couplePairDisplay)).first(),
      ).toBeVisible();

      const standardSeat = guestPage.locator('[data-seat-id="A1"]');
      const vipSeat = guestPage.locator('[data-seat-id="B1"]');
      const coupleSeat = guestPage.locator('[data-seat-id="D-P1"]');

      await expect(standardSeat).toHaveAttribute(
        'aria-label',
        new RegExp(`^Ghế A1, Thường, ${formatVndRegex(data.prices.standard).source}$`),
      );
      await expect(vipSeat).toHaveAttribute(
        'aria-label',
        new RegExp(`^Ghế B1, VIP, ${formatVndRegex(data.prices.vip).source}$`),
      );
      await expect(coupleSeat).toHaveAttribute(
        'aria-label',
        new RegExp(`^Ghế D-P1, Đôi, ${formatVndRegex(data.prices.couplePairDisplay).source}$`),
      );

      // Chọn 1 ghế mỗi loại để kiểm tra tổng tiền tạm tính phản ánh đúng bảng giá mới
      await standardSeat.click();
      await vipSeat.click();
      await coupleSeat.click();
      await expect(
        guestPage.getByText(formatVndRegex(data.prices.sampleSelectionTotalVnd)),
      ).toBeVisible();

      const [holdRes] = await Promise.all([
        guestPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/seat-holds',
        ),
        guestPage.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click(),
      ]);
      expect(holdRes.status()).toBe(200);
      await expect(guestPage).toHaveURL(new RegExp(`/booking/${showtimeId}/combos$`));

      await expect(guestPage.getByText(data.comboName)).toBeVisible();
      await expect(guestPage.getByText(formatVndRegex(data.comboPriceVnd))).toBeVisible();
    } finally {
      await guestContext.close();
    }
  });
});
