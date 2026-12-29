import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildKnexConfig,
  parseBooleanEnv,
  parsePositiveInt,
  requireEnv,
} from '../src/db/config.js';
import { SEED_IDS } from '../src/db/seed-ids.js';
import {
  AISLE_COL,
  AURA_CINEMAS,
  AURA_SCREENS,
  buildSeatGrid,
  SEAT_GRID_COLS,
} from '../src/db/seeds/01_cinemas_screens_seats.js';
import { CATALOG_MOVIES } from '../src/db/seeds/03_genres_and_movies.js';
import { DEMO_USERS } from '../src/db/seeds/02_users.js';
import {
  buildBaselinePricingRules,
  DEMO_CONCESSIONS,
} from '../src/db/seeds/04_pricing_holidays_concessions.js';
import { buildDemoShowtimes, vnDateTime } from '../src/db/seeds/05_showtimes.js';
import { buildDemoBookingSpecs } from '../src/db/seeds/06_demo_bookings.js';
import { classifyVnTimeSlot } from '../src/lib/time-slot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serviceRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serviceRoot, '..', '..');

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('@ctbs/api database config, migrations & seeds', () => {
  it('requireEnv throws fail-fast error when variable is missing or blank', () => {
    expect(() => requireEnv({}, 'API_DATABASE_URL')).toThrow(
      /Missing required environment variable: API_DATABASE_URL/,
    );
    expect(() => requireEnv({ API_DATABASE_URL: '   ' }, 'API_DATABASE_URL')).toThrow(
      /Missing required environment variable/,
    );
    expect(requireEnv({ API_DATABASE_URL: ' postgres://u:p@h/d ' }, 'API_DATABASE_URL')).toBe(
      'postgres://u:p@h/d',
    );
  });

  it('parsePositiveInt validates positive integers and rejects invalid values', () => {
    expect(parsePositiveInt(undefined, 5000, 'DB_STATEMENT_TIMEOUT_MS')).toBe(5000);
    expect(parsePositiveInt('3000', 5000, 'DB_STATEMENT_TIMEOUT_MS')).toBe(3000);
    expect(() => parsePositiveInt('0', 5000, 'DB_STATEMENT_TIMEOUT_MS')).toThrow(
      /Invalid environment variable/,
    );
    expect(() => parsePositiveInt('-10', 5000, 'DB_STATEMENT_TIMEOUT_MS')).toThrow(
      /Invalid environment variable/,
    );
    expect(() => parsePositiveInt('abc', 5000, 'DB_STATEMENT_TIMEOUT_MS')).toThrow(
      /Invalid environment variable/,
    );
  });

  it('parseBooleanEnv parses true/false/1/0 and rejects invalid booleans', () => {
    expect(parseBooleanEnv(undefined, false, 'DB_SSL')).toBe(false);
    expect(parseBooleanEnv('true', false, 'DB_SSL')).toBe(true);
    expect(parseBooleanEnv('1', false, 'DB_SSL')).toBe(true);
    expect(parseBooleanEnv('false', true, 'DB_SSL')).toBe(false);
    expect(parseBooleanEnv('0', true, 'DB_SSL')).toBe(false);
    expect(() => parseBooleanEnv('yes', false, 'DB_SSL')).toThrow(/Invalid environment variable/);
  });

  it('rejects invalid pool configuration when DB_POOL_MIN > DB_POOL_MAX', () => {
    expect(() =>
      buildKnexConfig('test', {
        API_TEST_DATABASE_URL: 'postgres://u:p@localhost:5432/cinema_api_test',
        DB_POOL_MIN: '8',
      }),
    ).toThrow(/DB_POOL_MIN \(8\) cannot exceed DB_POOL_MAX \(5\)/);
  });

  it('controls TLS via DB_SSL instead of hardcoding NODE_ENV=production', () => {
    const dockerProdCfg = buildKnexConfig('production', {
      API_DATABASE_URL: 'postgres://u:p@postgres:5432/cinema_api',
      DB_SSL: 'false',
    });
    const dockerConn =
      typeof dockerProdCfg.connection === 'function' ? dockerProdCfg.connection() : null;
    expect(dockerConn).toEqual({ connectionString: 'postgres://u:p@postgres:5432/cinema_api' });

    const cloudProdCfg = buildKnexConfig('production', {
      API_DATABASE_URL: 'postgres://u:p@cloud.db:5432/cinema_api',
      DB_SSL: 'true',
    });
    const cloudConn =
      typeof cloudProdCfg.connection === 'function' ? cloudProdCfg.connection() : null;
    expect(cloudConn).toEqual({
      connectionString: 'postgres://u:p@cloud.db:5432/cinema_api',
      ssl: { rejectUnauthorized: true },
    });
  });

  it('sets PostgreSQL statement_timeout and UTC timezone in pool.afterCreate', () => {
    const cfg = buildKnexConfig('development', {
      API_DATABASE_URL: 'postgres://u:p@localhost:5432/cinema_api',
      DB_STATEMENT_TIMEOUT_MS: '4500',
    });
    const queries: string[] = [];
    const fakeConn = {
      query(sql: string, cb: (err?: Error | null) => void) {
        queries.push(sql);
        cb(null);
      },
    };
    let doneCalled = false;
    cfg.pool?.afterCreate?.(fakeConn, (err: Error | null | undefined, conn: unknown) => {
      expect(err).toBeNull();
      expect(conn).toBe(fakeConn);
      doneCalled = true;
    });
    expect(doneCalled).toBe(true);
    expect(queries[0]).toBe("SET statement_timeout = 4500; SET TIME ZONE 'UTC';");
  });

  it('buildSeatGrid generates 12 seats/row with even halves so couple pairs never span the aisle', () => {
    const seats = buildSeatGrid(SEED_IDS.screens.langDaiHocRoom1);
    expect(seats).toHaveLength(8 * (SEAT_GRID_COLS - 1));
    expect(seats.some((s) => s.grid_col === AISLE_COL)).toBe(false);

    const coupleGroups = new Map<string, typeof seats>();
    for (const seat of seats.filter((s) => s.seat_type === 'couple')) {
      expect(seat.pair_group_code).toBeTruthy();
      const key = seat.pair_group_code as string;
      const list = coupleGroups.get(key) ?? [];
      list.push(seat);
      coupleGroups.set(key, list);
    }

    expect(coupleGroups.size).toBe(6);
    for (const pair of coupleGroups.values()) {
      expect(pair).toHaveLength(2);
      const [left, right] = pair.sort((a, b) => a.grid_col - b.grid_col);
      expect(left).toBeDefined();
      expect(right).toBeDefined();
      // Must be strictly adjacent (difference of 1 column) and on the same side of the aisle
      expect(right!.grid_col - left!.grid_col).toBe(1);
      expect(left!.grid_col < AISLE_COL).toBe(right!.grid_col < AISLE_COL);
    }
  });

  it('vnDateTime computes Vietnam calendar date accurately between 00:00 and 06:59 UTC+7', () => {
    // 2026-12-02 01:30:00+07:00 is 2026-12-01 18:30:00Z (previous UTC day!)
    const earlyMorningVn = new Date('2026-12-01T18:30:00.000Z');
    // +1 day at 14:00 VN must be 2026-12-03 14:00+07:00 = 2026-12-03 07:00:00Z
    const result = vnDateTime(1, 14, 0, earlyMorningVn);
    expect(result.toISOString()).toBe('2026-12-03T07:00:00.000Z');
  });

  it('SEED_IDS contains unique valid RFC-4122 v4 UUIDs for the AURA catalog', () => {
    const allIds = Object.values(SEED_IDS).flatMap((group) => Object.values(group));
    expect(allIds.length).toBeGreaterThanOrEqual(80);
    expect(new Set(allIds).size).toBe(allIds.length);
    for (const id of allIds) {
      expect(id).toMatch(UUID_V4_REGEX);
    }
    expect(Object.keys(SEED_IDS.cinemas)).toHaveLength(8);
    expect(Object.keys(SEED_IDS.screens)).toHaveLength(20);
    expect(Object.keys(SEED_IDS.users)).toHaveLength(29);
    expect(Object.keys(SEED_IDS.genres)).toHaveLength(14);
    expect(Object.keys(SEED_IDS.movies)).toHaveLength(21);
    expect(Object.keys(SEED_IDS.concessions)).toHaveLength(14);
    expect(SEED_IDS.users.managerTanPhu).toBeDefined();
    expect(SEED_IDS.users.staffTanPhu).toBeDefined();
  });

  it('seed catalog matches the 8 AURA cinemas and 21 demo movies with local posters', async () => {
    expect(AURA_CINEMAS.map(({ slug }) => slug)).toEqual([
      'lang-dai-hoc',
      'tan-phu',
      'ben-thanh',
      'binh-chanh',
      'tan-binh',
      'quan-7',
      'go-vap',
      'binh-thanh',
    ]);
    expect(AURA_CINEMAS.every(({ name }) => name.startsWith('AURA '))).toBe(true);
    expect(AURA_SCREENS).toHaveLength(20);
    expect(new Set(AURA_SCREENS.map(({ cinema_id }) => cinema_id))).toEqual(
      new Set(Object.values(SEED_IDS.cinemas)),
    );
    // Keep Làng Đại Học at 2 screens for public-catalog.db.test.ts compatibility
    expect(AURA_SCREENS.filter((s) => s.cinema_id === SEED_IDS.cinemas.langDaiHoc)).toHaveLength(2);

    expect(CATALOG_MOVIES).toHaveLength(21);
    expect(CATALOG_MOVIES.filter(({ status }) => status === 'now_showing')).toHaveLength(10);
    expect(CATALOG_MOVIES.filter(({ status }) => status === 'coming_soon')).toHaveLength(7);
    expect(CATALOG_MOVIES.filter(({ status }) => status === 'ended')).toHaveLength(4);
    expect(
      CATALOG_MOVIES.every(
        (movie) =>
          Boolean(movie.director) &&
          Boolean(movie.cast_members) &&
          Boolean(movie.synopsis) &&
          typeof movie.poster_url === 'string' &&
          movie.poster_url.startsWith('/posters/'),
      ),
    ).toBe(true);

    const publicDir = path.join(repoRoot, 'apps/web/public');
    const relativeAssets = [
      ...CATALOG_MOVIES.map((m) => m.poster_url as string),
      ...DEMO_CONCESSIONS.map((c) => c.image_url),
      ...AURA_CINEMAS.map((c) => `/theaters/${c.slug}.jpg`),
    ];
    for (const rel of relativeAssets) {
      const fullPath = path.join(publicDir, rel.replace(/^\/+/, ''));
      const stat = await fs.stat(fullPath);
      expect(stat.size).toBeGreaterThan(1024);
    }
  });

  it('DEMO_USERS covers all 4 authenticated roles across all 8 AURA cinemas', () => {
    expect(DEMO_USERS).toHaveLength(29);
    expect(new Set(DEMO_USERS.map((u) => u.email)).size).toBe(29);
    expect(new Set(DEMO_USERS.map((u) => u.role))).toEqual(
      new Set(['admin', 'manager', 'staff', 'customer']),
    );

    const allCinemaIds = new Set(Object.values(SEED_IDS.cinemas));
    const managerCinemas = new Set(
      DEMO_USERS.filter((u) => u.role === 'manager').map((u) => u.cinema_id),
    );
    const staffCinemas = new Set(
      DEMO_USERS.filter((u) => u.role === 'staff').map((u) => u.cinema_id),
    );
    expect(managerCinemas).toEqual(allCinemaIds);
    expect(staffCinemas).toEqual(allCinemaIds);
    expect(
      DEMO_USERS.filter((u) => u.role === 'admin' || u.role === 'customer').every(
        (u) => u.cinema_id === null,
      ),
    ).toBe(true);
    expect(DEMO_USERS.some((u) => u.is_email_verified === false)).toBe(true);
    expect(DEMO_USERS.some((u) => u.is_active === false)).toBe(true);
  });

  it('pricing rules and concessions seeds cover 2D/3D/IMAX seat tiers and 14 AURA combos', () => {
    const rules = buildBaselinePricingRules();
    expect(rules).toHaveLength(33);
    expect(new Set(rules.map((r) => r.id)).size).toBe(33);
    for (const rule of rules) {
      expect(rule.id).toMatch(UUID_V4_REGEX);
      expect(rule.price_vnd).toBeGreaterThan(0);
    }
    // Never override pricing for langDaiHoc or benThanh (used by exact VND integration tests)
    expect(
      rules.some(
        (r) =>
          r.cinema_id === SEED_IDS.cinemas.langDaiHoc || r.cinema_id === SEED_IDS.cinemas.benThanh,
      ),
    ).toBe(false);

    expect(DEMO_CONCESSIONS).toHaveLength(14);
    expect(new Set(DEMO_CONCESSIONS.map((c) => c.id)).size).toBe(14);
    for (const item of DEMO_CONCESSIONS) {
      expect(item.id).toMatch(UUID_V4_REGEX);
      expect(item.image_url).toMatch(/^\/snacks\/.*\.webp$/);
      expect(item.price_vnd).toBeGreaterThan(0);
    }
  });

  it('buildDemoShowtimes produces non-overlapping showtimes across all cinemas, screens, formats, and statuses', () => {
    const fixedNow = new Date('2026-12-15T04:00:00.000Z');
    const showtimes = buildDemoShowtimes(fixedNow);
    expect(showtimes.length).toBeGreaterThanOrEqual(180);
    expect(new Set(showtimes.map((s) => s.id)).size).toBe(showtimes.length);

    const screenById = new Map(AURA_SCREENS.map((s) => [s.id, s]));
    const byScreen = new Map<string, Array<{ startMs: number; endMs: number }>>();

    for (const st of showtimes) {
      expect(st.id).toMatch(UUID_V4_REGEX);
      const screen = screenById.get(st.screen_id);
      expect(screen).toBeDefined();
      expect(screen!.cinema_id).toBe(st.cinema_id);
      expect(screen!.supported_formats).toContain(st.format);

      const startMs = Date.parse(st.starts_at);
      const endMs = Date.parse(st.ends_at);
      expect(endMs).toBeGreaterThan(startMs);
      if (st.status !== 'cancelled') {
        const slots = byScreen.get(st.screen_id) ?? [];
        slots.push({ startMs, endMs });
        byScreen.set(st.screen_id, slots);
      }
    }

    for (const slots of byScreen.values()) {
      slots.sort((a, b) => a.startMs - b.startMs);
      for (let i = 1; i < slots.length; i += 1) {
        expect(slots[i]!.startMs).toBeGreaterThanOrEqual(slots[i - 1]!.endMs);
      }
    }

    expect(new Set(showtimes.map((s) => s.cinema_id))).toEqual(
      new Set(Object.values(SEED_IDS.cinemas)),
    );
    expect(new Set(showtimes.map((s) => s.screen_id))).toEqual(
      new Set(Object.values(SEED_IDS.screens)),
    );
    expect(new Set(showtimes.map((s) => s.format))).toEqual(new Set(['2D', '3D', 'IMAX']));
    expect(new Set(showtimes.map((s) => classifyVnTimeSlot(s.starts_at)))).toEqual(
      new Set(['morning', 'afternoon', 'evening', 'late_night']),
    );
    expect(new Set(showtimes.map((s) => s.status))).toEqual(
      new Set(['on_sale', 'completed', 'draft', 'cancelled']),
    );
    const onSaleMovieIds = new Set(
      showtimes.filter((s) => s.status === 'on_sale').map((s) => s.movie_id),
    );
    const nowShowingIds = CATALOG_MOVIES.filter((m) => m.status === 'now_showing').map((m) => m.id);
    expect(onSaleMovieIds).toEqual(new Set(nowShowingIds));
  });

  it('buildDemoBookingSpecs emits 100 valid idempotent bookings without pending_payment rows', () => {
    const fixedNow = new Date('2026-12-15T04:00:00.000Z');
    const showtimes = buildDemoShowtimes(fixedNow);
    const showtimeStatusById = new Map(showtimes.map((s) => [s.id, s.status]));
    const bookings = buildDemoBookingSpecs(fixedNow);

    expect(bookings).toHaveLength(100);
    expect(new Set(bookings.map((b) => b.id)).size).toBe(100);
    expect(new Set(bookings.map((b) => b.bookingCode)).size).toBe(100);
    expect(bookings.some((b) => b.status === 'pending_payment')).toBe(false);

    for (const b of bookings) {
      expect(b.id).toMatch(UUID_V4_REGEX);
      expect(b.totalAmountVnd).toBe(b.seatsTotalVnd + b.concessionsTotalVnd);
      expect(b.seats.reduce((sum, s) => sum + s.unitPriceVnd, 0)).toBe(b.seatsTotalVnd);
      expect(b.concessions.reduce((sum, c) => sum + c.lineTotalVnd, 0)).toBe(b.concessionsTotalVnd);

      const coupleSeats = b.seats.filter((s) => s.seatType === 'couple');
      expect(coupleSeats.length % 2).toBe(0);

      if (showtimeStatusById.get(b.showtimeId) === 'on_sale') {
        expect(b.seats.every((s) => ['E5', 'E6', 'F5', 'F6'].includes(s.seatCode))).toBe(true);
      }
    }
  });

  it('all 9 API migrations export up and down functions', async () => {
    const dir = path.join(serviceRoot, 'src/db/migrations');
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.js')).sort();
    expect(files).toHaveLength(9);

    for (const file of files) {
      const mod = await import(pathToFileURL(path.join(dir, file)).href);
      expect(typeof mod.up).toBe('function');
      expect(typeof mod.down).toBe('function');
    }
  });

  it('all critical cinema_api ERD constraints and indexes are present in migrations', async () => {
    const dir = path.join(serviceRoot, 'src/db/migrations');
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.js')).sort();
    const combinedSql = (
      await Promise.all(files.map((f) => fs.readFile(path.join(dir, f), 'utf8')))
    ).join('\n');

    const markers = [
      'CREATE EXTENSION IF NOT EXISTS btree_gist',
      'CREATE EXTENSION IF NOT EXISTS pg_trgm',
      'CREATE EXTENSION IF NOT EXISTS unaccent',
      'uq_screens_id_cinema',
      'chk_users_role_cinema_scope',
      'uq_users_email_lower',
      'idx_movies_title_trgm',
      'idx_movies_title_unaccent_trgm',
      'uq_showtimes_id_cinema',
      'fk_showtimes_screen_cinema',
      'idx_showtimes_cinema_search',
      'idx_showtimes_movie_search',
      'excl_showtimes_screen_overlap',
      'uq_seat_holds_showtime_seat',
      'idx_seat_holds_user_expires',
      'idx_seat_holds_ip_expires',
      'guest_manage_token_hash',
      'uq_bookings_id_showtime',
      'fk_bookings_showtime_cinema',
      'fk_booking_seats_booking_showtime',
      "('pending_payment', 'confirmed', 'cancelled', 'expired', 'refunded')",
      'uq_booking_seats_active',
      'booking_notification_outbox',
      'idx_booking_notification_outbox_retry',
    ];

    for (const marker of markers) {
      expect(combinedSql).toContain(marker);
    }
  });

  it('all 6 API seed files export seed(knex) and init-databases.sql isolates 3 DBs', async () => {
    const seedsDir = path.join(serviceRoot, 'src/db/seeds');
    const files = (await fs.readdir(seedsDir)).filter((f) => f.endsWith('.js')).sort();
    expect(files).toHaveLength(6);

    for (const file of files) {
      const mod = await import(pathToFileURL(path.join(seedsDir, file)).href);
      expect(typeof mod.seed).toBe('function');
    }

    const initSql = await fs.readFile(
      path.join(repoRoot, 'infra/postgres/init-databases.sql'),
      'utf8',
    );
    for (const db of ['cinema_api', 'cinema_payment', 'cinema_notification']) {
      expect(initSql).toContain(`CREATE DATABASE ${db}`);
      expect(initSql).toContain(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`);
    }
  });
});
