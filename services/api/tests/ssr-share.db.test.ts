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
  weekendImaxShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01',
  rollover2dShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02',
  draftShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee03',
  xssCinema: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee04',
  xssScreen: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee05',
  xssMovie: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee06',
  xssShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee07',
  inactiveCinema: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee08',
  inactiveCinemaScreen: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee09',
  inactiveCinemaShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee10',
  inactiveScreen: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee11',
  inactiveScreenShowtime: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee12',
} as const;

const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999';

describe.skipIf(!hasTestDatabase)(
  'SSR Share Routes & Enriched Demo Seeds (PostgreSQL 17 integration)',
  () => {
    let db: Knex;
    let app: Express;

    async function cleanupFixtures() {
      await db('showtimes')
        .whereIn('id', [
          TEST_IDS.weekendImaxShowtime,
          TEST_IDS.rollover2dShowtime,
          TEST_IDS.draftShowtime,
          TEST_IDS.xssShowtime,
          TEST_IDS.inactiveCinemaShowtime,
          TEST_IDS.inactiveScreenShowtime,
        ])
        .del();
      await db('movie_genres').where('movie_id', TEST_IDS.xssMovie).del();
      await db('movies').where('id', TEST_IDS.xssMovie).del();
      await db('screens')
        .whereIn('id', [TEST_IDS.xssScreen, TEST_IDS.inactiveCinemaScreen, TEST_IDS.inactiveScreen])
        .del();
      await db('cinemas').whereIn('id', [TEST_IDS.xssCinema, TEST_IDS.inactiveCinema]).del();
    }

    beforeAll(async () => {
      if (!process.env.SEED_DEMO_PASSWORD) {
        process.env.SEED_DEMO_PASSWORD = 'TestDemoPassword123!';
      }

      db = createDbClient('test');
      await db.migrate.latest();

      // Run seeds twice to verify full idempotency across repeated runs
      await db.seed.run();
      await db.seed.run();

      await cleanupFixtures();

      // Fixed future timestamps for deterministic Asia/Ho_Chi_Minh & VND assertions:
      // 1) 2027-08-15T12:30:00Z = 2027-08-15 19:30+07:00 (Chủ Nhật) -> Weekend IMAX: 170k/190k/200k
      // 2) 2027-08-16T17:30:00Z = 2027-08-17 00:30+07:00 (Thứ Ba) -> Weekday late_night 2D: 65k/95k/105k
      await db('showtimes').insert([
        {
          id: TEST_IDS.weekendImaxShowtime,
          movie_id: SEED_IDS.movies.conMatThuBa,
          cinema_id: SEED_IDS.cinemas.langDaiHoc,
          screen_id: SEED_IDS.screens.langDaiHocImax,
          format: 'IMAX',
          starts_at: '2027-08-15T12:30:00.000Z',
          ends_at: '2027-08-15T14:34:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerLangDaiHoc,
        },
        {
          id: TEST_IDS.rollover2dShowtime,
          movie_id: SEED_IDS.movies.meMin,
          cinema_id: SEED_IDS.cinemas.tanPhu,
          screen_id: SEED_IDS.screens.tanPhuRoom1,
          format: '2D',
          starts_at: '2027-08-16T17:30:00.000Z',
          ends_at: '2027-08-16T19:23:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerTanPhu,
        },
        {
          id: TEST_IDS.draftShowtime,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.benThanh,
          screen_id: SEED_IDS.screens.benThanhRoom1,
          format: '2D',
          starts_at: '2027-08-17T10:00:00.000Z',
          ends_at: '2027-08-17T12:10:00.000Z',
          status: 'draft',
          created_by: SEED_IDS.users.managerBenThanh,
        },
      ]);

      // Stored XSS payload records inside PostgreSQL
      await db('cinemas').insert({
        id: TEST_IDS.xssCinema,
        name: 'AURA <script>alert("cinema")</script>',
        slug: 'aura-xss-cinema',
        address: '123 "Street" <img src=x onerror=alert(1)>',
        city: 'TP.HCM & <svg>',
        phone: '02830000000',
        is_active: true,
      });

      await db('screens').insert({
        id: TEST_IDS.xssScreen,
        cinema_id: TEST_IDS.xssCinema,
        name: 'Phòng <script>alert("screen")</script>',
        supported_formats: ['2D'],
        row_count: 4,
        col_count: 4,
        is_active: true,
      });

      await db('movies').insert({
        id: TEST_IDS.xssMovie,
        title: 'Phim XSS <script>alert("movie")</script>',
        slug: 'xss-movie-test',
        synopsis: 'Nội dung <img src=x onerror=alert(1)> & "quote"',
        duration_minutes: 110,
        release_date: '2026-12-20',
        age_rating: 'T16',
        language: 'Tiếng Việt',
        subtitle: 'Phụ đề Việt',
        director: 'Đạo diễn <svg onload=alert(1)>',
        cast_members: 'Diễn viên <b>XSS</b>',
        poster_url: 'javascript:alert(1)',
        status: 'now_showing',
      });

      await db('movie_genres').insert({
        movie_id: TEST_IDS.xssMovie,
        genre_id: SEED_IDS.genres.action,
      });

      await db('showtimes').insert({
        id: TEST_IDS.xssShowtime,
        movie_id: TEST_IDS.xssMovie,
        cinema_id: TEST_IDS.xssCinema,
        screen_id: TEST_IDS.xssScreen,
        format: '2D',
        starts_at: '2027-08-15T12:30:00.000Z',
        ends_at: '2027-08-15T14:20:00.000Z',
        status: 'on_sale',
        created_by: SEED_IDS.users.admin,
      });

      // Inactive cinema & inactive screen fixtures to ensure SSR hides deactivated venues
      await db('cinemas').insert({
        id: TEST_IDS.inactiveCinema,
        name: 'AURA Tạm Đóng',
        slug: 'aura-tam-dong-test',
        address: '456 Test',
        city: 'TP. Hồ Chí Minh',
        phone: '02830000001',
        is_active: false,
      });

      await db('screens').insert([
        {
          id: TEST_IDS.inactiveCinemaScreen,
          cinema_id: TEST_IDS.inactiveCinema,
          name: 'Phòng Inactive Cinema',
          supported_formats: ['2D'],
          row_count: 4,
          col_count: 4,
          is_active: true,
        },
        {
          id: TEST_IDS.inactiveScreen,
          cinema_id: SEED_IDS.cinemas.benThanh,
          name: 'Phòng Bảo Trì',
          supported_formats: ['2D'],
          row_count: 4,
          col_count: 4,
          is_active: false,
        },
      ]);

      await db('showtimes').insert([
        {
          id: TEST_IDS.inactiveCinemaShowtime,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: TEST_IDS.inactiveCinema,
          screen_id: TEST_IDS.inactiveCinemaScreen,
          format: '2D',
          starts_at: '2027-08-18T10:00:00.000Z',
          ends_at: '2027-08-18T12:10:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.admin,
        },
        {
          id: TEST_IDS.inactiveScreenShowtime,
          movie_id: SEED_IDS.movies.traiGiamHanhPhuc,
          cinema_id: SEED_IDS.cinemas.benThanh,
          screen_id: TEST_IDS.inactiveScreen,
          format: '2D',
          starts_at: '2027-08-18T13:00:00.000Z',
          ends_at: '2027-08-18T15:10:00.000Z',
          status: 'on_sale',
          created_by: SEED_IDS.users.managerBenThanh,
        },
      ]);

      app = createApp({
        env: parseApiEnv({
          NODE_ENV: 'test',
          LOG_LEVEL: 'silent',
          CORS_ORIGIN: 'http://localhost:5173',
          RATE_LIMIT_MAX: '1000',
        }),
        logger: createLogger({ level: 'silent' }),
        database: db,
      });
    }, 30_000);

    afterAll(async () => {
      if (db) {
        await cleanupFixtures();
        await db.destroy();
      }
    });

    it('seeds complete demo dataset across all 5 roles, cinemas, 2D/3D/IMAX screens, seats, pricing, combos and on_sale showtimes', async () => {
      const [
        cinemaRows,
        screenRows,
        seatCount,
        userRows,
        movieRows,
        pricingCount,
        concessionRows,
        showtimeRows,
        bookingCount,
      ] = await Promise.all([
        db('cinemas').whereIn('id', Object.values(SEED_IDS.cinemas)).select('id', 'phone'),
        db('screens')
          .whereIn('id', Object.values(SEED_IDS.screens))
          .select('id', 'supported_formats'),
        db('seats')
          .whereIn('screen_id', Object.values(SEED_IDS.screens))
          .count('* as count')
          .first(),
        db('users').whereIn('id', Object.values(SEED_IDS.users)).select('role', 'cinema_id'),
        db('movies')
          .whereIn('id', Object.values(SEED_IDS.movies))
          .select('id', 'director', 'cast_members', 'synopsis', 'poster_url'),
        db('pricing_rules').where('is_active', true).count('* as count').first(),
        db('concession_items')
          .whereIn('id', Object.values(SEED_IDS.concessions))
          .select('id', 'image_url'),
        db('showtimes').select('id', 'cinema_id', 'format', 'status'),
        db('bookings').where('booking_code', 'like', 'CNM-DM%').count('* as count').first(),
      ]);

      expect(cinemaRows).toHaveLength(8);
      expect(cinemaRows.every((c) => Boolean(c.phone))).toBe(true);
      expect(screenRows).toHaveLength(20);
      const supportedFormats = new Set(screenRows.flatMap((s) => s.supported_formats as string[]));
      expect(supportedFormats).toEqual(new Set(['2D', '3D', 'IMAX']));
      expect(Number(seatCount?.count)).toBe(1920);

      // 4 authenticated DB roles (+ unauthenticated guest role = 5 total RBAC roles)
      expect(userRows).toHaveLength(29);
      expect(new Set(userRows.map((u) => u.role))).toEqual(
        new Set(['admin', 'manager', 'staff', 'customer']),
      );
      expect(
        new Set(userRows.filter((u) => u.role === 'manager').map((u) => u.cinema_id)),
      ).toHaveLength(8);
      expect(
        new Set(userRows.filter((u) => u.role === 'staff').map((u) => u.cinema_id)),
      ).toHaveLength(8);

      expect(movieRows).toHaveLength(21);
      expect(
        movieRows.every(
          (m) =>
            Boolean(m.director) &&
            Boolean(m.cast_members) &&
            Boolean(m.synopsis) &&
            String(m.poster_url).startsWith('/posters/'),
        ),
      ).toBe(true);

      expect(Number(pricingCount?.count)).toBeGreaterThanOrEqual(33);
      expect(concessionRows).toHaveLength(14);
      expect(concessionRows.every((c) => String(c.image_url).startsWith('/snacks/'))).toBe(true);

      expect(showtimeRows.filter((s) => s.status === 'on_sale').length).toBeGreaterThanOrEqual(100);
      expect(showtimeRows.filter((s) => s.status === 'completed').length).toBeGreaterThanOrEqual(
        50,
      );
      expect(showtimeRows.filter((s) => s.status === 'draft').length).toBeGreaterThanOrEqual(5);
      expect(showtimeRows.filter((s) => s.status === 'cancelled').length).toBeGreaterThanOrEqual(2);
      expect(new Set(showtimeRows.map((s) => s.cinema_id)).size).toBeGreaterThanOrEqual(8);
      expect(new Set(showtimeRows.map((s) => s.format))).toEqual(new Set(['2D', '3D', 'IMAX']));

      expect(Number(bookingCount?.count)).toBeGreaterThanOrEqual(80);
    });

    it('queries PostgreSQL for GET /share/movies/:idOrSlug by slug and UUID with VN times and VND prices', async () => {
      const slugRes = await request(app).get('/share/movies/trai-giam-hanh-phuc');
      expect(slugRes.status).toBe(200);
      expect(slugRes.headers['content-type']).toContain('text/html');
      expect(slugRes.headers['x-content-type-options']).toBe('nosniff');
      expect(slugRes.headers['content-security-policy']).toContain("script-src 'none'");
      expect(slugRes.text).toContain('Trại Giam Hạnh Phúc');
      expect(slugRes.text).toContain('Trung Lùn');
      expect(slugRes.text).toContain(
        '<meta property="og:image" content="http://localhost:5173/posters/trai-giam-hanh-phuc.jpg" />',
      );
      expect(slugRes.text).toContain(
        `http://localhost:5173/movies/${SEED_IDS.movies.traiGiamHanhPhuc}`,
      );
      expect(slugRes.text).toContain('Suất chiếu sắp tới (Asia/Ho_Chi_Minh)');
      expect(slugRes.text).toContain('₫');

      const uuidRes = await request(app).get(`/share/movies/${SEED_IDS.movies.traiGiamHanhPhuc}`);
      expect(uuidRes.status).toBe(200);
      expect(uuidRes.text).toContain('Trại Giam Hạnh Phúc');
    });

    it('queries PostgreSQL for GET /share/showtimes/:showtimeId with Asia/Ho_Chi_Minh time and VND seat pricing', async () => {
      const seededRes = await request(app).get(
        `/share/showtimes/${SEED_IDS.showtimes.langDaiHocRoom1Slot1}`,
      );
      expect(seededRes.status).toBe(200);
      expect(seededRes.text).toContain('Trại Giam Hạnh Phúc');
      expect(seededRes.text).toContain('AURA Làng Đại Học');
      expect(seededRes.text).toContain('₫');
      expect(seededRes.text).toContain(
        `http://localhost:5173/booking/${SEED_IDS.showtimes.langDaiHocRoom1Slot1}/seats`,
      );

      // Fixed Sunday 19:30+07:00 IMAX showtime
      const weekendImaxRes = await request(app).get(
        `/share/showtimes/${TEST_IDS.weekendImaxShowtime}`,
      );
      expect(weekendImaxRes.status).toBe(200);
      expect(weekendImaxRes.text).toContain('Con Mắt Thứ Ba');
      expect(weekendImaxRes.text).toContain('19:30 – 21:34');
      expect(weekendImaxRes.text).toContain('Chủ Nhật, 15/08/2027 (GMT+7)');
      expect(weekendImaxRes.text).toContain('170.000\u00a0₫');
      expect(weekendImaxRes.text).toContain('190.000\u00a0₫');
      expect(weekendImaxRes.text).toContain('200.000\u00a0₫');

      // Fixed UTC rollover 2027-08-16T17:30:00Z -> 00:30 on 17/08/2027 Thứ Ba (late_night 2D)
      const rolloverRes = await request(app).get(`/share/showtimes/${TEST_IDS.rollover2dShowtime}`);
      expect(rolloverRes.status).toBe(200);
      expect(rolloverRes.text).toContain('00:30 – 02:23');
      expect(rolloverRes.text).toContain('Thứ Ba, 17/08/2027 (GMT+7)');
      expect(rolloverRes.text).toContain('65.000\u00a0₫');
    });

    it('escapes stored XSS payloads from PostgreSQL and strips unsafe poster URLs on both SSR routes', async () => {
      const movieXssRes = await request(app).get('/share/movies/xss-movie-test');
      expect(movieXssRes.status).toBe(200);
      expect(movieXssRes.text).toContain(
        'Phim XSS &lt;script&gt;alert(&quot;movie&quot;)&lt;/script&gt;',
      );
      expect(movieXssRes.text).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(movieXssRes.text).toContain('&lt;svg onload=alert(1)&gt;');
      expect(movieXssRes.text).toContain('&lt;b&gt;XSS&lt;/b&gt;');
      expect(movieXssRes.text).toContain(
        'AURA &lt;script&gt;alert(&quot;cinema&quot;)&lt;/script&gt;',
      );
      expect(movieXssRes.text).not.toContain('<script>');
      expect(movieXssRes.text).not.toContain('javascript:alert(1)');
      expect(movieXssRes.text).not.toContain('<meta property="og:image"');

      const showtimeXssRes = await request(app).get(`/share/showtimes/${TEST_IDS.xssShowtime}`);
      expect(showtimeXssRes.status).toBe(200);
      expect(showtimeXssRes.text).toContain(
        'Phim XSS &lt;script&gt;alert(&quot;movie&quot;)&lt;/script&gt;',
      );
      expect(showtimeXssRes.text).toContain(
        'AURA &lt;script&gt;alert(&quot;cinema&quot;)&lt;/script&gt;',
      );
      expect(showtimeXssRes.text).toContain(
        'Phòng &lt;script&gt;alert(&quot;screen&quot;)&lt;/script&gt;',
      );
      expect(showtimeXssRes.text).not.toContain('<script>');
      expect(showtimeXssRes.text).not.toContain('javascript:alert(1)');
      expect(showtimeXssRes.text).not.toContain('<meta property="og:image"');
    });

    it('returns escaped 404 HTML for unknown records, draft showtimes, and reflected XSS params', async () => {
      const missingSlugRes = await request(app).get('/share/movies/khong-ton-tai');
      expect(missingSlugRes.status).toBe(404);
      expect(missingSlugRes.headers['content-type']).toContain('text/html');
      expect(missingSlugRes.text).toContain('Không tìm thấy phim');

      const missingMovieUuidRes = await request(app).get(`/share/movies/${UNKNOWN_UUID}`);
      expect(missingMovieUuidRes.status).toBe(404);

      const reflectedMovieXss = await request(app).get(
        '/share/movies/%3Cscript%3Ealert(1)%3C%2Fscript%3E',
      );
      expect(reflectedMovieXss.status).toBe(404);
      expect(reflectedMovieXss.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(reflectedMovieXss.text).not.toContain('<script>');

      const draftShowtimeRes = await request(app).get(`/share/showtimes/${TEST_IDS.draftShowtime}`);
      expect(draftShowtimeRes.status).toBe(404);
      expect(draftShowtimeRes.text).toContain('Không tìm thấy suất chiếu');

      const missingShowtimeUuidRes = await request(app).get(`/share/showtimes/${UNKNOWN_UUID}`);
      expect(missingShowtimeUuidRes.status).toBe(404);

      const reflectedShowtimeXss = await request(app).get(
        '/share/showtimes/%3Cimg%20src=x%20onerror=alert(1)%3E',
      );
      expect(reflectedShowtimeXss.status).toBe(404);
      expect(reflectedShowtimeXss.text).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(reflectedShowtimeXss.text).not.toContain('<img src=x');
    });

    it('returns 404 on GET /share/showtimes/:showtimeId when cinema or screen is inactive', async () => {
      const inactiveCinemaRes = await request(app).get(
        `/share/showtimes/${TEST_IDS.inactiveCinemaShowtime}`,
      );
      expect(inactiveCinemaRes.status).toBe(404);
      expect(inactiveCinemaRes.headers['cache-control']).toBe('no-store');
      expect(inactiveCinemaRes.text).toContain('Không tìm thấy suất chiếu');

      const inactiveScreenRes = await request(app).get(
        `/share/showtimes/${TEST_IDS.inactiveScreenShowtime}`,
      );
      expect(inactiveScreenRes.status).toBe(404);
      expect(inactiveScreenRes.headers['cache-control']).toBe('no-store');
      expect(inactiveScreenRes.text).toContain('Không tìm thấy suất chiếu');
    });
  },
);
