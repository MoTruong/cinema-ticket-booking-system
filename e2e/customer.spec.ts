import { expect, test } from '@playwright/test';
import {
  extractBookingEmailDetails,
  findBookableShowtime,
  formatVnDateText,
  formatVnTimeText,
  formatVndText,
  getApiBaseUrl,
  getSeededCustomerAccount,
  loginCustomerViaUi,
  waitForBookingTicketEmail,
} from './fixtures/booking.js';

test.describe('L3: Customer booking flow (authenticated)', () => {
  test('logs in, validates orphan seat rule, books couple seat, pays, verifies email QR & history', async ({
    page,
  }) => {
    const account = getSeededCustomerAccount(1);
    const discovery = await findBookableShowtime({
      requireCoupleSeat: true,
      requireOrphanCandidate: true,
    });
    const { showtime, availableCouplePairs, orphanCandidate } = discovery;
    const couplePair = availableCouplePairs[0]!;

    // 1. Đăng nhập tài khoản customer
    await loginCustomerViaUi(page, account);

    // 2. Truy cập trang Phim, tìm phim và chọn suất chiếu động
    await page.goto('/movies');
    const searchInput = page.getByRole('combobox', { name: 'Tìm phim' });
    await searchInput.fill(showtime.movieTitle);
    const movieLink = page.getByRole('link', { name: new RegExp(showtime.movieTitle) }).first();
    await expect(movieLink).toBeVisible();
    await movieLink.click();
    await expect(page).toHaveURL(new RegExp(`/movies/${showtime.movieId}$`));

    // 3. Mở trang chọn ghế của suất chiếu đã tìm được
    await page.goto(`/booking/${showtime.id}/seats`);
    await expect(page.getByRole('button', { name: 'Xác nhận chỗ ngồi' })).toBeVisible();

    // 4. Kiểm tra quy tắc ghế lẻ (orphan seat) trên UI
    expect(
      orphanCandidate,
      'Expected an orphan seat candidate on the discovered showtime',
    ).toBeTruthy();
    const { anchorSeat, skipSeat } = orphanCandidate!;
    const anchorBtn = page.locator(`[data-seat-id="${anchorSeat.seatCode}"]`);
    const skipBtn = page.locator(`[data-seat-id="${skipSeat.seatCode}"]`);
    await anchorBtn.click();
    await skipBtn.click();
    await page.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(/ghế lẻ/i);

    // Bỏ chọn 2 ghế thử nghiệm
    await anchorBtn.click();
    await skipBtn.click();

    // 5. Chọn ghế đôi và xác nhận giữ ghế
    const coupleBtn = page.locator(`[data-seat-id="${couplePair.pairGroupCode}"]`);
    await coupleBtn.click();
    await expect(coupleBtn).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/combos$`));

    // 6. Bỏ qua combo để sang bước xác nhận thông tin
    await page.getByRole('button', { name: 'Bỏ qua chọn bắp nước' }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/checkout$`));

    // 7. Xác minh thông tin khách hàng được điền sẵn từ hồ sơ
    await expect(page.getByLabel(/^Họ và tên/)).toHaveValue(account.fullName);
    await expect(page.getByLabel(/^Số điện thoại/)).toHaveValue(account.phone);
    const emailInput = page.getByLabel(/^Email/);
    await expect(emailInput).toHaveValue(account.email);
    await expect(emailInput).toHaveAttribute('readonly', '');

    // Kiểm tra tổng tiền ghế đôi trên Checkout
    const expectedTotalText = formatVndText(couplePair.totalPriceVnd);
    await expect(page.getByText(expectedTotalText).first()).toBeVisible();

    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/payment$`));

    // 8. Thanh toán bằng mã QR
    await expect(page.getByText(expectedTotalText).first()).toBeVisible();
    await page.getByRole('button', { name: /Tiếp tục với mã QR/i }).click();
    await expect(page).toHaveURL(/\/bookings\/result\/CNM-[A-Z0-9]+$/);

    const urlMatch = page.url().match(/\/bookings\/result\/(CNM-[A-Z0-9]+)/);
    const bookingCode = urlMatch![1]!;
    await expect(page.getByRole('heading', { name: 'Thanh toán thành công' })).toBeVisible();
    await expect(page.getByText(bookingCode).first()).toBeVisible();

    // 9. Kiểm tra email xác nhận qua Mailpit và đối chiếu QR từng ghế
    const email = await waitForBookingTicketEmail(account.email, bookingCode);
    const emailDetails = extractBookingEmailDetails(email);
    expect(emailDetails.bookingCode).toBe(bookingCode);
    expect(email.Text).toContain(showtime.movieTitle);

    for (const seat of couplePair.seats) {
      const qrFromEmail = emailDetails.seatQrMap.get(seat.seatCode);
      expect(qrFromEmail, `Missing QR in email for seat ${seat.seatCode}`).toBeTruthy();

      await page
        .getByRole('group', { name: 'Chọn ghế để xem vé' })
        .getByRole('button', { name: seat.seatCode })
        .click();
      await expect(page.getByRole('img', { name: `Mã QR vé ${qrFromEmail}` })).toBeVisible();
    }

    // 10. Truy cập lịch sử đặt vé và xác minh booking + giờ hiển thị theo Asia/Ho_Chi_Minh
    const expectedVnTime = formatVnTimeText(showtime.startsAt);
    const expectedVnDate = formatVnDateText(showtime.startsAt);

    await page.goto('/account/bookings');
    const historyItem = page.getByRole('link', { name: new RegExp(bookingCode) });
    await expect(historyItem).toBeVisible();
    await expect(historyItem).toContainText(showtime.movieTitle);
    await expect(historyItem).toContainText(expectedTotalText);
    await expect(historyItem).toContainText(expectedVnTime);
    await expect(historyItem).toContainText(expectedVnDate);

    await historyItem.click();
    await expect(page).toHaveURL(new RegExp(`/account/bookings/${bookingCode}$`));
    await expect(page.getByRole('heading', { name: showtime.movieTitle })).toBeVisible();
    await expect(page.getByText(bookingCode).first()).toBeVisible();
    await expect(page.getByText(expectedVnTime).first()).toBeVisible();
    await expect(page.getByText(expectedVnDate).first()).toBeVisible();

    // 11. Hủy vé theo chính sách (suất chiếu cách hiện tại >= 3 giờ) và kiểm tra hậu điều kiện
    await page.getByRole('button', { name: 'Hủy vé' }).click();
    const cancelDialog = page.getByRole('dialog');
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByLabel('Lý do hủy').fill('Thay đổi lịch trình');

    const cancelRequestPromise = page.waitForRequest(
      (req) => req.url().includes(`/bookings/${bookingCode}/cancel`) && req.method() === 'POST',
    );
    await cancelDialog.getByRole('button', { name: 'Xác nhận hủy vé' }).click();
    const cancelRequest = await cancelRequestPromise;
    const authHeader = cancelRequest.headers()['authorization'];
    expect(authHeader).toBeTruthy();

    await expect(page.getByText(/Đã hủy|Đã hoàn tiền/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hủy vé' })).toHaveCount(0);

    // Không cho phép hủy lại lần thứ 2 (409 BOOKING_NOT_CANCELLABLE)
    const apiBase = getApiBaseUrl();
    const duplicateCancelRes = await fetch(
      `${apiBase}/bookings/${encodeURIComponent(bookingCode)}/cancel`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader!,
        },
        body: JSON.stringify({}),
      },
    );
    expect(duplicateCancelRes.status).toBe(409);

    // Vé đã hủy không còn QR hoạt động trên trang kết quả
    await page.goto(`/bookings/result/${bookingCode}`);
    await expect(page.getByRole('heading', { name: 'Đơn hàng đã hủy' })).toBeVisible();
    await expect(page.locator('svg[aria-label^="Mã QR vé"]')).toHaveCount(0);

    // Ghế đôi đã hủy được giải phóng trở lại trạng thái available
    await expect
      .poll(async () => {
        const seatsRes = await fetch(
          `${apiBase}/showtimes/${encodeURIComponent(showtime.id)}/seats`,
        );
        if (!seatsRes.ok) return false;
        const seatsJson = (await seatsRes.json()) as {
          seats?: Array<{ seatCode: string; status: string }>;
        };
        return couplePair.seats.every(
          (s) =>
            seatsJson.seats?.find((item) => item.seatCode === s.seatCode)?.status === 'available',
        );
      })
      .toBe(true);
  });

  test('rejects incomplete couple seat configuration and prevents concurrent double-booking across two browser contexts', async ({
    browser,
  }) => {
    const account1 = getSeededCustomerAccount(1);
    const account2 = getSeededCustomerAccount(2);
    const discovery = await findBookableShowtime({
      requireCoupleSeat: true,
      minAvailableStandard: 2,
    });
    const { showtime, availableCouplePairs, availableStandard } = discovery;
    const coupleSeatHalf = availableCouplePairs[0]!.seats[0]!;
    const contestedSeat = availableStandard[0]!;
    const apiBase = getApiBaseUrl();

    // A. Kiểm tra API từ chối cấu hình ghế đôi không hợp lệ (chỉ gửi 1 nửa cặp ghế đôi)
    const incompleteCoupleRes = await fetch(`${apiBase}/seat-holds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showtimeId: showtime.id, seatIds: [coupleSeatHalf.seatId] }),
    });
    expect(incompleteCoupleRes.status).toBe(422);

    // B. Hai phiên trình duyệt độc lập cùng tranh chấp 1 ghế
    const ctx1 = await browser.newContext();
    const ctx2 = await browser.newContext();
    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    try {
      await loginCustomerViaUi(page1, account1);
      await loginCustomerViaUi(page2, account2);

      await page1.goto(`/booking/${showtime.id}/seats`);
      await page2.goto(`/booking/${showtime.id}/seats`);

      const seat1 = page1.locator(`[data-seat-id="${contestedSeat.seatCode}"]`);
      const seat2 = page2.locator(`[data-seat-id="${contestedSeat.seatCode}"]`);
      await expect(seat1).toBeVisible();
      await expect(seat2).toBeVisible();

      // Phiên 2 chọn sẵn ghế trước khi phiên 1 giữ
      await seat2.click();

      // Phiên 1 chọn và giữ ghế thành công
      await seat1.click();
      await page1.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
      await expect(page1).toHaveURL(new RegExp(`/booking/${showtime.id}/combos$`));

      // Phiên 2 cố gắng giữ cùng ghế phải nhận lỗi xung đột và không chuyển trang
      await page2.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
      await expect(page2).toHaveURL(new RegExp(`/booking/${showtime.id}/seats$`));
      await expect(page2.getByRole('alert')).toBeVisible();
    } finally {
      await ctx1.close();
      await ctx2.close();
    }
  });
});
