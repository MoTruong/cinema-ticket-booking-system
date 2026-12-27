import type { Express } from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseApiEnv } from '../src/config/env.js';
import { createDbClient } from '../src/db/client.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import { createLogger } from '../src/lib/logger.js';

const hasTestDatabase = Boolean(process.env.API_TEST_DATABASE_URL?.trim());

const TEST_IDS = {
  inactiveCinema: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
  morningShowtime: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02',
  lateNightSameDayShowtime: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03',
  earlyMorningNextVnDayShowtime: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa04',
  draftShowtime: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa05',
  cinemaPricingOverride: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa06',
  inactivePricingRule: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa07',
  inactiveConcession: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa08',
  cinemaConcession: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa09',
  upcomingFilterScreen: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa10',
  pastOnSaleShowtime: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa11',
  futureOnSaleShowtime: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa12',
} as const;

const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

describe.skipIf(!hasTestDatabase)(
  'Public Catalog & Showtimes API (PostgreSQL 17 integration)',
  () => {
    let db: Knex;
    let app: Express;

    beforeAll(async () => {
      if (!process.env.SEED_DEMO_PASSWORD) {
        process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
      }

      db = createDbClient('test');
      await db.migrate.latest();
      await db.seed.run();

      // Clean up any leftover fixtures from an interrupted run
      await db('showtimes')
        .whereIn('id', [
          TEST_IDS.morningShowtime,
          TEST_IDS.lateNightSameDayShowtime,
          TEST_IDS.earlyMorningNextVnDayShowtime,
          TEST_IDS.draftShowtime,
          TEST_IDS.pastOnSaleShowtime,
          TEST_IDS.futureOnSaleShowtime,
        ])
        .del();
      await db('screens').where('id', TEST_IDS.upcomingFilterScreen).del();
      await db('pricing_rules')
        .whereIn('id', [TEST_IDS.cinemaPricingOverride, TEST_IDS.inactivePricingRule])
        .del();
      await db('concession_items')
        .whereIn('id', [TEST_IDS.inactiveConcession, TEST_IDS.cinemaConcession])
        .del();
      await db('cinemas').where('id', TEST_IDS.inactiveCinema).del();

      await db('cinemas').insert({
        id: TEST_IDS.inactiveCinema,
        name: 'AURA Đã Đóng Cửa',
        slug: 'aura-da-dong-cua',
        address: '99 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
        city: 'TP. Hồ Chí Minh',
        phone: '02838229999',
        is_active: false,
      });

      await db('screens').insert({
        id: TEST_IDS.upcomingFilterScreen,
        cinema_id: TEST_IDS.inactiveCinema,
        name: 'Phòng Test Upcoming',
        supported_formats: ['2D'],
        row_count: 5,
        col_count: 8,
        is_active: true,
      });

      const nowMs = Date.now();
      await db('showtimes').insert([
        {
          id: TEST_IDS.pastOnSaleShowtime,
          movie_id: SEED_IDS.movies.conMatThuBa,
          cinema_id: TEST_IDS.inactiveCinema,
          screen_id: TEST_IDS.upcomingFilterScreen,
          format: '2D',
          starts_at: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(),
          ends_at: new Date(nowMs - 60 * 60 * 1000).toISOString(),
          status: 'on_sale',
          created_by: SEED_IDS.users.admin,
        },
        {
          id: TEST_IDS.futureOnSaleShowtime,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: TEST_IDS.inactiveCinema,
          screen_id: TEST_IDS.upcomingFilterScreen,
          format: '2D',
          starts_at: new Date(nowMs + 2 * 60 * 60 * 1000).toISOString(),
          ends_at: new Date(nowMs + 4 * 60 * 60 * 1000).toISOString(),
          status: 'on_sale',
          created_by: SEED_IDS.users.admin,
        },
      ]);

      // Fixed Monday in Vietnam (2026-12-21): weekday
      await db('showtimes').insert([
        {
          id: TEST_IDS.morningShowtime,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2026-12-21T09:00:00+07:00',
          ends_at: '2026-12-21T11:20:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.lateNightSameDayShowtime,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocRoom1,
          format: '2D',
          starts_at: '2026-12-21T23:30:00+07:00', // 16:30Z on 2026-12-21
          ends_at: '2026-12-22T01:30:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.earlyMorningNextVnDayShowtime,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          screen_id: SEED_IDS.screens.tanPhuRoom1,
          format: '3D',
          starts_at: '2026-12-22T00:30:00+07:00', // 17:30Z on 2026-12-21 (next day in VN!)
          ends_at: '2026-12-22T02:30:00+07:00',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerTanPhu,
        },
        {
          id: TEST_IDS.draftShowtime,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocImax,
          format: 'IMAX',
          starts_at: '2026-12-21T15:00:00+07:00',
          ends_at: '2026-12-21T17:30:00+07:00',
          status: 'draft',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
      ]);

      await db('pricing_rules').insert([
        {
          id: TEST_IDS.cinemaPricingOverride,
          name: 'AURA Làng Đại Học Morning 2D Promo',
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          format: '2D',
          seat_type: 'standard',
          day_type: 'weekday',
          time_slot: 'morning',
          price_vnd: 55000,
          effective_from: '2026-01-01',
          effective_to: null,
          priority: 50,
          is_active: true,
        },
        {
          id: TEST_IDS.inactivePricingRule,
          name: 'Inactive Cheap Rule',
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          format: '2D',
          seat_type: 'standard',
          day_type: 'weekday',
          time_slot: 'morning',
          price_vnd: 10000,
          effective_from: '2026-01-01',
          effective_to: null,
          priority: 100,
          is_active: false,
        },
      ]);

      await db('concession_items').insert([
        {
          id: TEST_IDS.cinemaConcession,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          name: 'Combo Riêng Làng Đại Học',
          description: 'Chỉ bán tại AURA Làng Đại Học',
          image_url: '/images/concessions/lang-dai-hoc.webp',
          price_vnd: 99000,
          is_active: true,
        },
        {
          id: TEST_IDS.inactiveConcession,
          cinema_id: null,
          name: 'Combo Ngừng Bán',
          description: 'Không còn áp dụng',
          image_url: null,
          price_vnd: 45000,
          is_active: false,
        },
      ]);

      const env = parseApiEnv({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        RATE_LIMIT_MAX: '1000',
      });
      const logger = createLogger({ level: 'silent' });
      app = createApp({ env, logger, database: db });
    }, 30_000);

    afterAll(async () => {
      if (db) {
        await db('showtimes')
          .whereIn('id', [
            TEST_IDS.morningShowtime,
            TEST_IDS.lateNightSameDayShowtime,
            TEST_IDS.earlyMorningNextVnDayShowtime,
            TEST_IDS.draftShowtime,
            TEST_IDS.pastOnSaleShowtime,
            TEST_IDS.futureOnSaleShowtime,
          ])
          .del();
        await db('screens').where('id', TEST_IDS.upcomingFilterScreen).del();
        await db('pricing_rules')
          .whereIn('id', [TEST_IDS.cinemaPricingOverride, TEST_IDS.inactivePricingRule])
          .del();
        await db('concession_items')
          .whereIn('id', [TEST_IDS.inactiveConcession, TEST_IDS.cinemaConcession])
          .del();
        await db('cinemas').where('id', TEST_IDS.inactiveCinema).del();
        await db.destroy();
      }
    });

    it('lists cinemas with pagination, city/isActive/q filters, and retrieves cinema + screens', async () => {
      const listRes = await request(app).get(
        '/api/v1/cinemas?city=TP.%20H%E1%BB%93%20Ch%C3%AD%20Minh&isActive=true&q=L%C3%A0ng&page=1&pageSize=10',
      );
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(1);
      expect(listRes.body.data[0].id).toBe(SEED_IDS.cinemas.langDaiHoc);

      const inactiveRes = await request(app).get('/api/v1/cinemas?isActive=false');
      expect(inactiveRes.status).toBe(200);
      expect(inactiveRes.body.data.map((c: { id: string }) => c.id)).toContain(
        TEST_IDS.inactiveCinema,
      );

      const detailRes = await request(app).get(`/api/v1/cinemas/${SEED_IDS.cinemas.langDaiHoc}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.slug).toBe('lang-dai-hoc');

      const screensRes = await request(app).get(
        `/api/v1/cinemas/${SEED_IDS.cinemas.langDaiHoc}/screens`,
      );
      expect(screensRes.status).toBe(200);
      expect(screensRes.body.data).toHaveLength(2);

      const missingRes = await request(app).get(`/api/v1/cinemas/${UNKNOWN_UUID}/screens`);
      expect(missingRes.status).toBe(404);
    });

    it('lists genres, paginates/sorts movies with whitelisted columns, and serves autocomplete', async () => {
      const genresRes = await request(app).get('/api/v1/genres');
      expect(genresRes.status).toBe(200);
      expect(genresRes.body.data.length).toBeGreaterThanOrEqual(5);

      const page1 = await request(app).get(
        '/api/v1/movies?page=1&pageSize=2&sortBy=durationMinutes&sortOrder=asc',
      );
      expect(page1.status).toBe(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.pagination.totalItems).toBeGreaterThanOrEqual(3);
      expect(page1.body.data[0].durationMinutes).toBeLessThanOrEqual(
        page1.body.data[1].durationMinutes,
      );

      const genreFiltered = await request(app).get(
        `/api/v1/movies?status=coming_soon&genreId=${SEED_IDS.genres.sciFi}`,
      );
      expect(genreFiltered.status).toBe(200);
      expect(genreFiltered.body.data.map((m: { id: string }) => m.id)).toContain(
        SEED_IDS.movies.hanhTrinhNganHa,
      );

      const autocompleteRes = await request(app).get(
        '/api/v1/movies/autocomplete?q=H%C3%A0nh&limit=5',
      );
      expect(autocompleteRes.status).toBe(200);
      expect(autocompleteRes.body.data[0].id).toBe(SEED_IDS.movies.hanhTrinhNganHa);

      const detailRes = await request(app).get(`/api/v1/movies/${SEED_IDS.movies.hanhTrinhNganHa}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.genres.length).toBeGreaterThanOrEqual(2);

      const missingMovie = await request(app).get(`/api/v1/movies/${UNKNOWN_UUID}`);
      expect(missingMovie.status).toBe(404);
    });

    it('supports accent-insensitive, case-insensitive, NFC/NFD, đ/Đ, and whitespace-normalized Vietnamese movie search', async () => {
      const queriesForConMatThuBa = [
        'con mat thu',
        'con mắt thứ',
        'CON MAT THU',
        'Con Mắt Thứ Ba',
        'con m',
        'mat thu ba',
        'con mat thu ba',
        '  con   mat   thu  ',
        'con mắt thứ'.normalize('NFD'),
      ];

      for (const q of queriesForConMatThuBa) {
        const autoRes = await request(app).get(
          `/api/v1/movies/autocomplete?q=${encodeURIComponent(q)}&limit=8`,
        );
        expect(autoRes.status).toBe(200);
        expect(autoRes.body.data.map((m: { id: string }) => m.id)).toContain(
          SEED_IDS.movies.conMatThuBa,
        );

        const listRes = await request(app).get(`/api/v1/movies?q=${encodeURIComponent(q)}`);
        expect(listRes.status).toBe(200);
        expect(listRes.body.data.map((m: { id: string }) => m.id)).toContain(
          SEED_IDS.movies.conMatThuBa,
        );
      }

      // đ / Đ handling (Đêm Trăng Cuối & Mèo Mây Đi Lạc)
      for (const q of ['dem trang cuoi', 'Đêm Trăng Cuối', 'đêm trăng']) {
        const autoRes = await request(app).get(
          `/api/v1/movies/autocomplete?q=${encodeURIComponent(q)}&limit=8`,
        );
        expect(autoRes.status).toBe(200);
        expect(autoRes.body.data.map((m: { id: string }) => m.id)).toContain(
          SEED_IDS.movies.demTrangCuoi,
        );

        const listRes = await request(app).get(`/api/v1/movies?q=${encodeURIComponent(q)}`);
        expect(listRes.status).toBe(200);
        expect(listRes.body.data.map((m: { id: string }) => m.id)).toContain(
          SEED_IDS.movies.demTrangCuoi,
        );
      }

      const meoRes = await request(app).get(
        `/api/v1/movies/autocomplete?q=${encodeURIComponent('meo may di lac')}&limit=8`,
      );
      expect(meoRes.status).toBe(200);
      expect(meoRes.body.data.map((m: { id: string }) => m.id)).toContain(
        SEED_IDS.movies.meoMayDiLac,
      );

      // Non-matching query returns empty list
      const noMatchAuto = await request(app).get('/api/v1/movies/autocomplete?q=xyz123abc&limit=8');
      expect(noMatchAuto.status).toBe(200);
      expect(noMatchAuto.body.data).toEqual([]);

      const noMatchList = await request(app).get('/api/v1/movies?q=xyz123abc');
      expect(noMatchList.status).toBe(200);
      expect(noMatchList.body.data).toEqual([]);
    });

    it('protects against SQL injection on q and sortBy against real PostgreSQL 17', async () => {
      const sqliSearch = await request(app).get(
        "/api/v1/movies?q=';%20DROP%20TABLE%20movies;%20--",
      );
      expect(sqliSearch.status).toBe(200);
      expect(sqliSearch.body.data).toEqual([]);

      const sqliAutocomplete = await request(app).get(
        "/api/v1/movies/autocomplete?q='%20OR%20'1'='1",
      );
      expect(sqliAutocomplete.status).toBe(200);
      expect(sqliAutocomplete.body.data).toEqual([]);

      // Confirm movies table is completely intact
      const afterRes = await request(app).get('/api/v1/movies');
      expect(afterRes.status).toBe(200);
      expect(afterRes.body.data.length).toBeGreaterThanOrEqual(3);

      const sqliSort = await request(app).get('/api/v1/movies?sortBy=title;DROP%20TABLE%20movies');
      expect(sqliSort.status).toBe(400);
    });

    it('filters showtimes by VN date boundary, timeSlot, format, status and resolves minPriceVnd', async () => {
      const startedAt = performance.now();
      const dateFiltered = await request(app).get(
        '/api/v1/showtimes?date=2026-12-21&status=on_sale&sortBy=startsAt&sortOrder=asc',
      );
      const elapsedMs = performance.now() - startedAt;

      expect(dateFiltered.status).toBe(200);
      expect(elapsedMs).toBeLessThan(200);

      const returnedIds = dateFiltered.body.data.map((s: { id: string }) => s.id);
      expect(returnedIds).toContain(TEST_IDS.morningShowtime);
      expect(returnedIds).toContain(TEST_IDS.lateNightSameDayShowtime);
      // 2026-12-22 00:30+07:00 belongs to VN date 2026-12-22, NOT 2026-12-21
      expect(returnedIds).not.toContain(TEST_IDS.earlyMorningNextVnDayShowtime);
      expect(returnedIds).not.toContain(TEST_IDS.draftShowtime);

      const morningOnly = await request(app).get(
        `/api/v1/showtimes?cinemaId=${SEED_IDS.cinemas.langDaiHoc}&date=2026-12-21&format=2D&timeSlot=morning`,
      );
      expect(morningOnly.status).toBe(200);
      expect(morningOnly.body.data).toHaveLength(1);
      expect(morningOnly.body.data[0].id).toBe(TEST_IDS.morningShowtime);
      // Cinema-specific active morning rule (55,000 VND) beats global 75,000 and ignores inactive 10,000
      expect(morningOnly.body.data[0].minPriceVnd).toBe(55000);

      const detailRes = await request(app).get(`/api/v1/showtimes/${TEST_IDS.morningShowtime}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.minPriceVnd).toBe(55000);
      expect(detailRes.body.movieTitle).toBe('Trại Giam Hạnh Phúc');

      const upcomingRes = await request(app).get(
        `/api/v1/showtimes?cinemaId=${TEST_IDS.inactiveCinema}&status=on_sale&upcomingOnly=true`,
      );
      expect(upcomingRes.status).toBe(200);
      expect(upcomingRes.body.data.map((s: { id: string }) => s.id)).toEqual([
        TEST_IDS.futureOnSaleShowtime,
      ]);

      const allOnSaleRes = await request(app).get(
        `/api/v1/showtimes?cinemaId=${TEST_IDS.inactiveCinema}&status=on_sale`,
      );
      expect(allOnSaleRes.status).toBe(200);
      expect(allOnSaleRes.body.data.map((s: { id: string }) => s.id)).toEqual([
        TEST_IDS.pastOnSaleShowtime,
        TEST_IDS.futureOnSaleShowtime,
      ]);
    });

    it('lists active pricing rules and concessions scoped by optional cinemaId', async () => {
      const langDaiHocRules = await request(app).get(
        `/api/v1/pricing-rules?cinemaId=${SEED_IDS.cinemas.langDaiHoc}`,
      );
      expect(langDaiHocRules.status).toBe(200);
      const langDaiHocRuleIds = langDaiHocRules.body.data.map((r: { id: string }) => r.id);
      expect(langDaiHocRuleIds).toContain(TEST_IDS.cinemaPricingOverride);
      expect(langDaiHocRuleIds).not.toContain(TEST_IDS.inactivePricingRule);

      const tanPhuConcessions = await request(app).get(
        `/api/v1/concessions?cinemaId=${SEED_IDS.cinemas.tanPhu}`,
      );
      expect(tanPhuConcessions.status).toBe(200);
      const tanPhuConcessionIds = tanPhuConcessions.body.data.map((c: { id: string }) => c.id);
      expect(tanPhuConcessionIds).toContain(SEED_IDS.concessions.comboSolo);
      expect(tanPhuConcessionIds).not.toContain(TEST_IDS.cinemaConcession);
      expect(tanPhuConcessionIds).not.toContain(TEST_IDS.inactiveConcession);
    });
  },
);
