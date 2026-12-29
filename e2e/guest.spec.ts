import { expect, test } from '@playwright/test';
import {
  createGuestContact,
  extractBookingEmailDetails,
  findBookableShowtime,
  formatVndText,
  getApiBaseUrl,
  waitForBookingTicketEmail,
} from './fixtures/booking.js';

test.describe('L4: Guest booking, lookup, masking, and cancellation', () => {
  test('books VIP seat + combo as guest, verifies total, Mailpit QR, masked lookup in new context, and cancels ticket', async ({
    browser,
  }) => {
    const discovery = await findBookableShowtime({ requireVipSeat: true });
    const { showtime, availableVip } = discovery;
    const vipSeat = availableVip[0]!;
    const vipPrice = Number(vipSeat.priceVnd ?? vipSeat.unitPriceVnd ?? 0);
    expect(vipPrice).toBeGreaterThan(0);

    const guest = createGuestContact();
    const apiBase = getApiBaseUrl();

    // Lấy danh sách combo thật từ API để tính tổng tiền kỳ vọng
    const concessionsRes = await fetch(`${apiBase}/concessions`);
    expect(concessionsRes.ok).toBe(true);
    const concessionsJson = (await concessionsRes.json()) as {
      data?: Array<{ id: string; name: string; priceVnd: number }>;
    };
    const combo = concessionsJson.data?.[0];
    expect(combo).toBeTruthy();

    const expectedTotal = vipPrice + Number(combo!.priceVnd);
    const expectedTotalText = formatVndText(expectedTotal);

    const guestContext = await browser.newContext();
    const page = await guestContext.newPage();

    let bookingCode = '';
    let guestManageUrl = '';
    let guestManageToken = '';

    try {
      // 1. Mở trang chọn ghế khi chưa đăng nhập
      await page.goto(`/booking/${showtime.id}/seats`);
      const vipBtn = page.locator(`[data-seat-id="${vipSeat.seatCode}"]`);
      await expect(vipBtn).toBeVisible();
      await vipBtn.click();
      await page.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
      await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/combos$`));

      // 2. Chọn combo đồ ăn
      await page.getByRole('button', { name: `Thêm 1 ${combo!.name}` }).click();
      await page.getByRole('button', { name: /Xác nhận thông tin/i }).click();
      await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/checkout$`));

      // 3. Nhập thông tin khách vãng lai & kiểm tra tổng tiền = VIP + combo
      await page.getByLabel(/^Họ và tên/).fill(guest.fullName);
      await page.getByLabel(/^Số điện thoại/).fill(guest.phone);
      await page.getByLabel(/^Email/).fill(guest.email);
      await expect(page.getByText(expectedTotalText).first()).toBeVisible();

      await page.getByRole('checkbox').check();
      await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
      await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/payment$`));

      // 4. Thanh toán thành công
      await expect(page.getByText(expectedTotalText).first()).toBeVisible();
      await page.getByRole('button', { name: /Tiếp tục với mã QR/i }).click();
      await expect(page).toHaveURL(/\/bookings\/result\/CNM-[A-Z0-9]+/);

      const match = page.url().match(/\/bookings\/result\/(CNM-[A-Z0-9]+)/);
      bookingCode = match![1]!;
      await expect(page.getByRole('heading', { name: 'Thanh toán thành công' })).toBeVisible();
      await expect(page.getByText(expectedTotalText).first()).toBeVisible();

      // 5. Kiểm tra email xác nhận qua Mailpit và đối chiếu QR trên web
      const email = await waitForBookingTicketEmail(guest.email, bookingCode);
      const emailDetails = extractBookingEmailDetails(email);
      expect(emailDetails.bookingCode).toBe(bookingCode);
      expect(emailDetails.guestManageUrl).toBeTruthy();
      expect(emailDetails.guestManageToken).toBeTruthy();
      guestManageUrl = emailDetails.guestManageUrl!;
      guestManageToken = emailDetails.guestManageToken!;

      const qrFromEmail = emailDetails.seatQrMap.get(vipSeat.seatCode);
      expect(qrFromEmail).toBeTruthy();
      await expect(page.getByRole('img', { name: `Mã QR vé ${qrFromEmail}` })).toBeVisible();
    } finally {
      await guestContext.close();
    }

    // 6. Mở browser context mới hoàn toàn (không dùng session cũ) để tra cứu & hủy vé
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();

    try {
      // A. Tra cứu công khai chỉ bằng mã booking: dữ liệu nhạy cảm phải được che
      await freshPage.goto('/tickets/lookup');
      await freshPage.getByLabel('Mã đặt chỗ').fill(bookingCode);
      await freshPage.getByRole('button', { name: 'Tra cứu' }).click();

      await expect(freshPage.getByRole('heading', { name: showtime.movieTitle })).toBeVisible();
      await expect(freshPage.getByText(bookingCode).first()).toBeVisible();
      await expect(freshPage.getByText(expectedTotalText).first()).toBeVisible();
      // Đảm bảo thông tin nhạy cảm bị che đúng định dạng *** (không khớp chú thích tĩnh ****) và không lộ email/SĐT đầy đủ
      const ticketCard = freshPage.locator('article');
      await expect(ticketCard.getByText(/^[a-z0-9]{1,2}\*{3}@/i)).toBeVisible();
      await expect(ticketCard.getByText(/^\d{3}\*{3}\d{4}$/)).toBeVisible();
      await expect(freshPage.getByText(guest.email)).toHaveCount(0);
      await expect(freshPage.getByText(guest.phone)).toHaveCount(0);

      // Không cho phép hủy trái phép với token giả (404 BOOKING_NOT_FOUND theo IDOR)
      const unauthorizedCancelRes = await fetch(
        `${apiBase}/bookings/${encodeURIComponent(bookingCode)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guestManageToken: 'invalid-guest-token' }),
        },
      );
      expect(unauthorizedCancelRes.status).toBe(404);

      // B. Mở liên kết quản lý từ email để hủy vé hợp lệ
      await freshPage.goto(guestManageUrl);
      await expect(freshPage.getByRole('heading', { name: showtime.movieTitle })).toBeVisible();
      await freshPage.getByRole('button', { name: 'Hủy vé' }).click();

      const dialog = freshPage.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Xác nhận hủy vé' }).click();

      // Xác minh chuyển sang trạng thái đã hủy / đã hoàn tiền & ẩn nút hủy vé
      await expect(freshPage.getByText(/Đã hủy|Đã hoàn tiền/).first()).toBeVisible();
      await expect(freshPage.getByRole('button', { name: 'Hủy vé' })).toHaveCount(0);

      // C. Không cho phép hủy lại lần thứ 2
      const duplicateCancelRes = await fetch(
        `${apiBase}/bookings/${encodeURIComponent(bookingCode)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guestManageToken }),
        },
      );
      expect(duplicateCancelRes.status).toBe(409);

      // D. Vé đã hủy không còn QR hoạt động trên trang kết quả
      await freshPage.goto(
        `/bookings/result/${bookingCode}?token=${encodeURIComponent(guestManageToken)}`,
      );
      await expect(freshPage.getByRole('heading', { name: 'Đơn hàng đã hủy' })).toBeVisible();
      await expect(freshPage.locator('svg[aria-label^="Mã QR vé"]')).toHaveCount(0);

      // E. Ghế đã hủy được giải phóng trở lại trạng thái available
      const seatsAfterRes = await fetch(
        `${apiBase}/showtimes/${encodeURIComponent(showtime.id)}/seats`,
      );
      expect(seatsAfterRes.ok).toBe(true);
      const seatsAfterJson = (await seatsAfterRes.json()) as {
        seats?: Array<{ seatCode: string; status: string }>;
      };
      const releasedSeat = seatsAfterJson.seats?.find((s) => s.seatCode === vipSeat.seatCode);
      expect(releasedSeat?.status).toBe('available');
    } finally {
      await freshContext.close();
    }
  });

  test('does not confirm booking when payment fails', async ({ page }) => {
    const discovery = await findBookableShowtime({ minAvailableStandard: 1 });
    const { showtime, availableStandard } = discovery;
    const seat = availableStandard[0]!;
    const guest = createGuestContact();

    await page.goto(`/booking/${showtime.id}/seats`);
    await page.locator(`[data-seat-id="${seat.seatCode}"]`).click();
    await page.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/combos$`));

    await page.getByRole('button', { name: 'Bỏ qua chọn bắp nước' }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/checkout$`));

    await page.getByLabel(/^Họ và tên/).fill(guest.fullName);
    await page.getByLabel(/^Số điện thoại/).fill(guest.phone);
    await page.getByLabel(/^Email/).fill(guest.email);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/payment$`));

    // Gửi outcome: 'FAILED' tới payment service thật để kiểm tra thanh toán thất bại
    await page.route('**/checkout', async (route) => {
      if (route.request().method() === 'POST') {
        await route.continue({
          postData: JSON.stringify({ outcome: 'FAILED' }),
        });
        return;
      }
      await route.continue();
    });
    await page.getByRole('button', { name: /Tiếp tục với mã QR/i }).click();
    await expect(page.getByRole('heading', { name: 'Thanh toán không thành công' })).toBeVisible();
    await expect(page).not.toHaveURL(/\/bookings\/result\//);
  });

  test('cancels booking at payment step, releases seat, and renders ticket unusable', async ({
    page,
  }) => {
    const discovery = await findBookableShowtime({ minAvailableStandard: 1 });
    const { showtime, availableStandard } = discovery;
    const seat = availableStandard[0]!;
    const guest = createGuestContact();
    const apiBase = getApiBaseUrl();

    await page.goto(`/booking/${showtime.id}/seats`);
    await page.locator(`[data-seat-id="${seat.seatCode}"]`).click();
    await page.getByRole('button', { name: 'Xác nhận chỗ ngồi' }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/combos$`));

    await page.getByRole('button', { name: 'Bỏ qua chọn bắp nước' }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/checkout$`));

    await page.getByLabel(/^Họ và tên/).fill(guest.fullName);
    await page.getByLabel(/^Số điện thoại/).fill(guest.phone);
    await page.getByLabel(/^Email/).fill(guest.email);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /Tiếp tục thanh toán/i }).click();
    await expect(page).toHaveURL(new RegExp(`/booking/${showtime.id}/payment$`));

    // Gửi outcome: 'CANCELLED' tới payment service thật để kiểm tra hủy ở bước thanh toán
    await page.route('**/checkout', async (route) => {
      if (route.request().method() === 'POST') {
        await route.continue({
          postData: JSON.stringify({ outcome: 'CANCELLED' }),
        });
        return;
      }
      await route.continue();
    });
    const [createBookingRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/v1/bookings',
      ),
      page.getByRole('button', { name: /Tiếp tục với mã QR/i }).click(),
    ]);
    expect(createBookingRes.status()).toBe(201);
    const createBookingBody = (await createBookingRes.json()) as {
      booking?: { bookingCode?: string };
      bookingCode?: string;
    };
    const bookingCode = (
      createBookingBody.booking?.bookingCode ??
      createBookingBody.bookingCode ??
      ''
    ).trim();
    expect(bookingCode).toMatch(/^CNM-[A-Z0-9]+$/);
    await expect(page.getByRole('heading', { name: 'Thanh toán không thành công' })).toBeVisible();
    await expect(page).not.toHaveURL(/\/bookings\/result\//);

    // Ghế được giải phóng trở lại trạng thái available sau webhook payment.cancelled
    await expect
      .poll(async () => {
        const seatsRes = await fetch(
          `${apiBase}/showtimes/${encodeURIComponent(showtime.id)}/seats`,
        );
        if (!seatsRes.ok) return null;
        const seatsJson = (await seatsRes.json()) as {
          seats?: Array<{ seatCode: string; status: string }>;
        };
        return seatsJson.seats?.find((s) => s.seatCode === seat.seatCode)?.status ?? null;
      })
      .toBe('available');

    // Vé bị hủy không còn dùng được (tra cứu hiển thị Đã hủy, trang kết quả không có QR)
    await page.goto('/tickets/lookup');
    await page.getByLabel('Mã đặt chỗ').fill(bookingCode);
    await page.getByRole('button', { name: 'Tra cứu' }).click();
    await expect(page.getByText('Đã hủy').first()).toBeVisible();

    await page.goto(`/bookings/result/${bookingCode}`);
    await expect(page.getByRole('heading', { name: 'Đơn hàng đã hủy' })).toBeVisible();
    await expect(page.locator('svg[aria-label^="Mã QR vé"]')).toHaveCount(0);
  });
});
