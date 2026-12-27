import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext } from '@playwright/test';
import { loginViaApi, loginViaUi } from './fixtures/auth.js';
import {
  bookSeatsAsCustomer,
  extractTicketQrCodesFromEmail,
} from './fixtures/operations-booking.js';
import {
  DEMO_ACCOUNTS,
  SEEDED_CINEMA_NAMES,
  formatVnDateAndTime,
  getDemoPassword,
  getE2eApiBaseUrl,
} from './fixtures/env.js';
import {
  attemptCheckInViaApi,
  createIsolatedScreenForCinema,
  fetchBookingDetail,
  fetchOccupancyReport,
  fetchRevenueReport,
  type ApiErrorBody,
  type OccupancyReportBody,
  type RevenueReportBody,
} from './fixtures/ops.js';
import { waitForEmail } from './helpers/mailpit.js';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

test.describe('L5: Showtime operations lifecycle, ticket check-in, scoping, and reports', () => {
  test('manager schedules and runs showtime lifecycle, customer books, staff checks in, rejects duplicate and cross-cinema scans, and reports match', async ({
    browser,
  }) => {
    test.setTimeout(120_000);

    const uniqueSuffix = `${Date.now()}-${randomUUID().slice(0, 6)}`;
    const screenName = `Phòng E2E L5 ${uniqueSuffix}`;
    const apiBaseUrl = getE2eApiBaseUrl();
    const password = getDemoPassword();

    const adminAuth = await loginViaApi(apiBaseUrl, { email: DEMO_ACCOUNTS.admin, password });

    // 15 minutes in the future: strictly bookable by customer AND inside the 30-min check-in window.
    const startAt = new Date(Date.now() + 15 * 60_000);
    const { date: startDate, time: startTime } = formatVnDateAndTime(startAt);

    const contexts: BrowserContext[] = [];
    const openContext = async () => {
      const ctx = await browser.newContext();
      contexts.push(ctx);
      return ctx;
    };

    try {
      // ── 1. Manager creates draft showtime & opens for sale (draft -> on_sale) ──
      const managerContext = await openContext();
      const managerPage = await managerContext.newPage();

      const managerLangDaiHocAuth = await loginViaUi(managerPage, {
        email: DEMO_ACCOUNTS.managerLangDaiHoc,
        password,
        expectedUrlPattern: /\/manager\/showtimes$/,
      });

      const langDaiHocCinemaId = managerLangDaiHocAuth.user.cinemaId;
      if (!langDaiHocCinemaId) {
        throw new Error('manager.langdaihoc@cinema.local must be assigned to a cinema');
      }

      const { screenId, totalSeats } = await createIsolatedScreenForCinema(
        apiBaseUrl,
        adminAuth.accessToken,
        {
          cinemaId: langDaiHocCinemaId,
          screenName,
          formats: ['2D'],
        },
      );

      const baselineReportRes = await fetchRevenueReport(
        apiBaseUrl,
        managerLangDaiHocAuth.accessToken,
        {
          from: startDate,
          to: startDate,
          groupBy: 'cinema',
        },
      );
      expect(baselineReportRes.status).toBe(200);
      const baselineSummary = (baselineReportRes.body as RevenueReportBody).summary;

      await managerPage.goto(
        `/manager/showtimes?date=${encodeURIComponent(startDate)}&pageSize=20`,
      );
      await managerPage.getByRole('button', { name: 'Tạo suất chiếu' }).click();

      const createDialog = managerPage.getByRole('dialog');
      await expect(createDialog).toBeVisible();
      await expect(
        createDialog.getByRole('heading', { name: 'Tạo suất chiếu nháp' }),
      ).toBeVisible();

      const cinemaSelect = createDialog.locator('#st-cinema');
      await expect(cinemaSelect).toBeDisabled();
      await expect(cinemaSelect).toHaveValue(langDaiHocCinemaId);

      const movieSelect = createDialog.locator('#st-movie');
      await expect(movieSelect.locator('option').first()).toBeAttached();
      const selectedMovieId = await movieSelect.inputValue();
      expect(selectedMovieId).toBeTruthy();

      const screenSelect = createDialog.locator('#st-screen');
      await expect(screenSelect.locator(`option[value="${screenId}"]`)).toBeAttached();
      await screenSelect.selectOption(screenId);

      await createDialog.locator('#st-format').selectOption('2D');

      const startDateInput = createDialog.getByLabel(/^Ngày bắt đầu/);
      const startTimeInput = createDialog.getByLabel(/^Giờ bắt đầu/);
      await startDateInput.fill(startDate);
      await startTimeInput.fill(startTime);
      await expect(startDateInput).toHaveValue(startDate);
      await expect(startTimeInput).toHaveValue(startTime);

      const [createShowtimeRes] = await Promise.all([
        managerPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/showtimes',
        ),
        createDialog.getByRole('button', { name: 'Tạo suất nháp' }).click(),
      ]);
      expect(createShowtimeRes.status()).toBe(201);
      const createdShowtime = (await createShowtimeRes.json()) as {
        id: string;
        movieId: string;
        status: string;
      };
      expect(createdShowtime.status).toBe('draft');
      const showtimeId = createdShowtime.id;
      const movieId = createdShowtime.movieId;

      await expect(createDialog).toBeHidden();

      const managerRow = managerPage.locator('tbody tr', { hasText: screenName });
      await expect(managerRow).toBeVisible();
      await expect(managerRow).toContainText('Nháp');

      const [openSaleRes] = await Promise.all([
        managerPage.waitForResponse(
          (res) =>
            res.request().method() === 'PATCH' &&
            new URL(res.url()).pathname === `/api/v1/showtimes/${showtimeId}/status`,
        ),
        managerRow.getByRole('button', { name: 'Mở bán' }).click(),
      ]);
      expect(openSaleRes.status()).toBe(200);
      const openSaleBody = (await openSaleRes.json()) as { status: string };
      expect(openSaleBody.status).toBe('on_sale');

      await expect(managerRow).toContainText('Đang mở bán');
      await expect(managerRow.getByRole('button', { name: 'Bắt đầu' })).toBeVisible();

      // ── 2. Customer books A1, A2 + AURA Solo using reusable L3 helper ──
      const customerContext = await openContext();
      const customerPage = await customerContext.newPage();

      const customerAuth = await loginViaUi(customerPage, {
        email: DEMO_ACCOUNTS.customer,
        password,
      });

      const bookingResult = await bookSeatsAsCustomer(customerPage, {
        cinemaId: langDaiHocCinemaId,
        showtimeId,
        startDate,
        seatCodes: ['A1', 'A2'],
        comboName: 'AURA Solo',
        expectedCustomer: { email: DEMO_ACCOUNTS.customer },
      });

      const ticketA1 = bookingResult.tickets.find((t) => t.seatCode === 'A1')?.ticketQrCode;
      const ticketA2 = bookingResult.tickets.find((t) => t.seatCode === 'A2')?.ticketQrCode;
      if (!ticketA1 || !ticketA2) {
        throw new Error('Expected QR codes for both seats A1 and A2');
      }

      const ticketEmail = await waitForEmail({
        to: DEMO_ACCOUNTS.customer,
        subjectIncludes: bookingResult.bookingCode,
        timeoutMs: 30_000,
      });
      const emailQrCodes = extractTicketQrCodesFromEmail(ticketEmail);
      expect(emailQrCodes).toContain(ticketA1);
      expect(emailQrCodes).toContain(ticketA2);

      const bookingDetail = await fetchBookingDetail(
        apiBaseUrl,
        customerAuth.accessToken,
        bookingResult.bookingCode,
      );

      // ── 3. Cross-cinema Staff rejection (staff.tanphu@cinema.local) ──
      const otherStaffContext = await openContext();
      const otherStaffPage = await otherStaffContext.newPage();

      const staffTanPhuAuth = await loginViaUi(otherStaffPage, {
        email: DEMO_ACCOUNTS.staffTanPhu,
        password,
        expectedUrlPattern: /\/staff\/check-in$/,
      });

      await expect(otherStaffPage.getByTestId('ops-scope-badge')).toContainText(
        SEEDED_CINEMA_NAMES.tanPhu,
      );

      const otherShowtimeSection = otherStaffPage.locator('section[aria-label="Chọn suất chiếu"]');
      await expect(otherShowtimeSection).toBeVisible();
      await expect(otherShowtimeSection).not.toContainText(screenName);

      const findNearestButton = otherStaffPage.getByRole('button', {
        name: 'Xem ngày có suất gần nhất',
      });
      const otherScanInput = otherStaffPage.getByPlaceholder('Quét hoặc nhập mã vé');
      const firstOtherShowtimeCard = otherShowtimeSection.locator('button[aria-pressed]').first();

      await expect(findNearestButton.or(firstOtherShowtimeCard)).toBeVisible();
      if (await findNearestButton.isVisible()) {
        await findNearestButton.click();
      } else {
        await firstOtherShowtimeCard.click();
      }

      await expect(otherScanInput).toBeVisible();
      await otherScanInput.fill(ticketA1);

      const [crossCinemaUiRes] = await Promise.all([
        otherStaffPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/tickets/check-in',
        ),
        otherStaffPage.getByRole('button', { name: 'Soát vé' }).click(),
      ]);
      expect(crossCinemaUiRes.status()).toBe(403);
      const crossCinemaUiBody = (await crossCinemaUiRes.json()) as ApiErrorBody;
      expect(crossCinemaUiBody.error?.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      const otherAlert = otherStaffPage.getByRole('alert');
      await expect(otherAlert).toBeVisible();
      await expect(otherAlert).not.toContainText('Vé hợp lệ');

      await otherStaffPage.goto(`/staff/showtimes/${showtimeId}/attendees`);
      await expect(otherStaffPage.getByRole('alert')).toContainText(
        'Suất chiếu không thuộc cụm rạp được gán.',
      );

      const crossCinemaApiRes = await attemptCheckInViaApi(
        apiBaseUrl,
        staffTanPhuAuth.accessToken,
        {
          showtimeId,
          ticketQrCode: ticketA1,
        },
      );
      expect(crossCinemaApiRes.status).toBe(403);
      expect(crossCinemaApiRes.body.error?.code).toBe('AUTH_CINEMA_SCOPE_FORBIDDEN');

      // ── 4. Same-cinema Staff check-in, duplicate rejection, and attendee counts ──
      const staffContext = await openContext();
      const staffPage = await staffContext.newPage();

      const staffLangDaiHocAuth = await loginViaUi(staffPage, {
        email: DEMO_ACCOUNTS.staffLangDaiHoc,
        password,
        expectedUrlPattern: /\/staff\/check-in$/,
      });

      const dateFilterInput = staffPage.getByLabel('Ngày chiếu');
      if ((await dateFilterInput.inputValue()) !== startDate) {
        await dateFilterInput.fill(startDate);
      }

      const staffShowtimeCard = staffPage.getByRole('button', {
        name: new RegExp(escapeRegExp(screenName)),
      });
      await expect(staffShowtimeCard).toBeVisible();
      await staffShowtimeCard.click();

      await expect(staffPage.getByText('Đã soát 0/2 vé')).toBeVisible();
      await expect(staffPage.getByText('Chưa soát 2 vé')).toBeVisible();

      const scanInput = staffPage.getByPlaceholder('Quét hoặc nhập mã vé');
      const scanButton = staffPage.getByRole('button', { name: 'Soát vé' });

      // First scan (A1) -> 200
      await scanInput.fill(ticketA1);
      const [firstScanRes] = await Promise.all([
        staffPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/tickets/check-in',
        ),
        scanButton.click(),
      ]);
      expect(firstScanRes.status()).toBe(200);
      await expect(staffPage.getByRole('status')).toContainText('✓ Vé hợp lệ: ghế A1');
      await expect(staffPage.getByText('Đã soát 1/2 vé')).toBeVisible();
      await expect(staffPage.getByText('Chưa soát 1 vé')).toBeVisible();

      // Duplicate scan (A1) -> 409
      await scanInput.fill(ticketA1);
      const [dupScanRes] = await Promise.all([
        staffPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/tickets/check-in',
        ),
        scanButton.click(),
      ]);
      expect(dupScanRes.status()).toBe(409);
      const dupScanBody = (await dupScanRes.json()) as ApiErrorBody;
      expect(dupScanBody.error?.code).toBe('TICKET_ALREADY_CHECKED_IN');
      await expect(staffPage.getByRole('alert')).toContainText('Vé này đã được soát trước đó.');
      await expect(staffPage.getByText('Đã soát 1/2 vé')).toBeVisible();
      await expect(staffPage.getByText('Chưa soát 1 vé')).toBeVisible();

      // Second scan (A2) -> 200
      await scanInput.fill(ticketA2);
      const [secondScanRes] = await Promise.all([
        staffPage.waitForResponse(
          (res) =>
            res.request().method() === 'POST' &&
            new URL(res.url()).pathname === '/api/v1/tickets/check-in',
        ),
        scanButton.click(),
      ]);
      expect(secondScanRes.status()).toBe(200);
      await expect(staffPage.getByRole('status')).toContainText('✓ Vé hợp lệ: ghế A2');
      await expect(staffPage.getByText('Đã soát 2/2 vé')).toBeVisible();
      await expect(staffPage.getByText('Chưa soát 0 vé')).toBeVisible();

      // Attendee detail page shows both seats checked in
      await staffPage.getByRole('link', { name: 'Xem danh sách khán giả' }).click();
      await expect(staffPage).toHaveURL(new RegExp(`/staff/showtimes/${showtimeId}/attendees$`));
      await expect(staffPage.getByText('Đã soát 2/2 vé')).toBeVisible();
      await expect(staffPage.getByText('Chưa soát 0 vé')).toBeVisible();
      await expect(staffPage.locator('tbody tr', { hasText: ticketA1 })).toContainText('Đã soát');
      await expect(staffPage.locator('tbody tr', { hasText: ticketA2 })).toContainText('Đã soát');

      // ── 5. Manager transitions on_sale -> started -> completed ──
      const [startRes] = await Promise.all([
        managerPage.waitForResponse(
          (res) =>
            res.request().method() === 'PATCH' &&
            new URL(res.url()).pathname === `/api/v1/showtimes/${showtimeId}/status`,
        ),
        managerRow.getByRole('button', { name: 'Bắt đầu' }).click(),
      ]);
      expect(startRes.status()).toBe(200);
      expect(((await startRes.json()) as { status: string }).status).toBe('started');
      await expect(managerRow).toContainText('Đang chiếu');
      await expect(managerRow.getByRole('button', { name: 'Kết thúc' })).toBeVisible();

      const [completeRes] = await Promise.all([
        managerPage.waitForResponse(
          (res) =>
            res.request().method() === 'PATCH' &&
            new URL(res.url()).pathname === `/api/v1/showtimes/${showtimeId}/status`,
        ),
        managerRow.getByRole('button', { name: 'Kết thúc' }).click(),
      ]);
      expect(completeRes.status()).toBe(200);
      expect(((await completeRes.json()) as { status: string }).status).toBe('completed');
      await expect(managerRow).toContainText('Đã kết thúc');
      await expect(managerRow.getByRole('button', { name: 'Bắt đầu' })).toHaveCount(0);
      await expect(managerRow.getByRole('button', { name: 'Kết thúc' })).toHaveCount(0);
      await expect(managerRow.getByRole('button', { name: 'Hủy suất' })).toHaveCount(0);

      // Post-completion check-in rejected & showtime removed from active staff check-in list
      const postCompleteCheckIn = await attemptCheckInViaApi(
        apiBaseUrl,
        staffLangDaiHocAuth.accessToken,
        {
          showtimeId,
          ticketQrCode: ticketA1,
        },
      );
      expect(postCompleteCheckIn.status).toBe(409);
      expect(['SHOWTIME_ALREADY_COMPLETED', 'TICKET_ALREADY_CHECKED_IN']).toContain(
        postCompleteCheckIn.body.error?.code,
      );

      await staffPage.goto(`/staff/check-in?date=${encodeURIComponent(startDate)}`);
      await expect(staffPage.locator('section[aria-label="Chọn suất chiếu"]')).not.toContainText(
        screenName,
      );

      // ── 6. Manager statistics & cross-cinema report scoping ──
      const occupancyRes = await fetchOccupancyReport(
        apiBaseUrl,
        managerLangDaiHocAuth.accessToken,
        {
          from: startDate,
          to: startDate,
          movieId,
        },
      );
      expect(occupancyRes.status).toBe(200);
      const occupancyBody = occupancyRes.body as OccupancyReportBody;
      const occupancyItem = occupancyBody.items.find((item) => item.showtimeId === showtimeId);
      expect(occupancyItem).toBeDefined();
      expect(occupancyItem!.totalSeats).toBe(totalSeats);
      expect(occupancyItem!.soldSeats).toBe(2);
      expect(occupancyItem!.occupancyRate).toBe(16.67);

      const finalRevenueRes = await fetchRevenueReport(
        apiBaseUrl,
        managerLangDaiHocAuth.accessToken,
        {
          from: startDate,
          to: startDate,
          groupBy: 'cinema',
        },
      );
      expect(finalRevenueRes.status).toBe(200);
      const finalSummary = (finalRevenueRes.body as RevenueReportBody).summary;
      expect(finalSummary.totalBookings).toBe(baselineSummary.totalBookings + 1);
      expect(finalSummary.totalTicketsSold).toBe(baselineSummary.totalTicketsSold + 2);
      expect(finalSummary.totalSeatsRevenueVnd).toBe(
        baselineSummary.totalSeatsRevenueVnd + bookingDetail.seatsTotalVnd,
      );
      expect(finalSummary.totalConcessionsRevenueVnd).toBe(
        baselineSummary.totalConcessionsRevenueVnd + bookingDetail.concessionsTotalVnd,
      );
      expect(finalSummary.totalRevenueVnd).toBe(
        baselineSummary.totalRevenueVnd + bookingDetail.totalAmountVnd,
      );

      const managerTanPhuAuth = await loginViaApi(apiBaseUrl, {
        email: DEMO_ACCOUNTS.managerTanPhu,
        password,
      });
      const crossCinemaReportRes = await fetchOccupancyReport(
        apiBaseUrl,
        managerTanPhuAuth.accessToken,
        {
          from: startDate,
          to: startDate,
          cinemaId: langDaiHocCinemaId,
        },
      );
      expect(crossCinemaReportRes.status).toBe(403);
    } finally {
      await Promise.all(contexts.map((ctx) => ctx.close()));
    }
  });
});
