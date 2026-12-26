import {
  CinemaSchema,
  ConcessionItemSchema,
  GenreSchema,
  MovieAutocompleteItemSchema,
  MovieSchema,
  PaginatedCinemasResponseSchema,
  PaginatedMoviesResponseSchema,
  PaginatedShowtimesResponseSchema,
  PricingRuleSchema,
  ScreenSchema,
  ShowtimeDetailSchema,
} from '@ctbs/shared';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseApiEnv } from '../src/config/env.js';
import { createLogger } from '../src/lib/logger.js';

interface CapturedSqlQuery {
  text: string;
  values: unknown[];
}

type QueryResponder = (sql: string, values: unknown[]) => Record<string, unknown>[];

function createMockPgKnex(responder: QueryResponder): {
  db: Knex;
  queries: CapturedSqlQuery[];
} {
  const queries: CapturedSqlQuery[] = [];
  const db = knex({
    client: 'pg',
    connection: { connectionString: 'postgres://mock:mock@127.0.0.1:5432/mock' },
    pool: { min: 0, max: 1 },
  });

  const client = db.client as unknown as {
    acquireConnection: () => Promise<{
      query: (
        cfg: { text: string; values?: unknown[] },
        cb: (
          err: Error | null,
          res?: { command: string; rows: unknown[]; rowCount: number },
        ) => void,
      ) => void;
    }>;
    releaseConnection: () => Promise<void>;
  };

  client.acquireConnection = async () => ({
    query(cfg, cb) {
      const values = cfg.values ?? [];
      queries.push({ text: cfg.text, values });
      try {
        const rows = responder(cfg.text, values);
        cb(null, { command: 'SELECT', rows, rowCount: rows.length });
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)));
      }
    },
  });
  client.releaseConnection = async () => {};

  return { db, queries };
}

function buildTestApp(db: Knex) {
  const env = parseApiEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGIN: 'http://localhost:5173',
    RATE_LIMIT_MAX: '1000',
  });
  const logger = createLogger({ level: 'silent' });
  return createApp({ env, logger, database: db });
}

const CINEMA_ID = '11111111-1111-4111-8111-111111111101';
const SCREEN_ID = '22222222-2222-4222-8222-222222222201';
const GENRE_ID = '44444444-4444-4444-8444-444444444401';
const MOVIE_ID = '55555555-5555-4555-8555-555555555501';
const MOVIE_ID_2 = '55555555-5555-4555-8555-555555555502';
const CONCESSION_ID = '66666666-6666-4666-8666-666666666601';
const SHOWTIME_ID = '77777777-7777-4777-8777-777777777701';
const PRICING_RULE_ID = '88888888-8888-4888-8888-888888888801';
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999';

const SAMPLE_CINEMA_ROW = {
  id: CINEMA_ID,
  name: 'CineStar Vincom Dong Khoi',
  slug: 'cinestar-vincom-dong-khoi',
  address: '72 Le Thanh Ton, District 1',
  city: 'Ho Chi Minh City',
  phone: '02838221234',
  is_active: true,
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
};

const SAMPLE_SCREEN_ROW = {
  id: SCREEN_ID,
  cinema_id: CINEMA_ID,
  name: 'Screen 01',
  supported_formats: ['2D', '3D'],
  row_count: 8,
  col_count: 13,
  is_active: true,
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
};

const SAMPLE_MOVIE_ROW = {
  id: MOVIE_ID,
  title: 'Galaxy Odyssey',
  slug: 'galaxy-odyssey',
  synopsis: 'Space journey.',
  duration_minutes: 132,
  release_date: '2026-11-20',
  end_date: '2027-01-15',
  age_rating: 'T13',
  language: 'English',
  subtitle: 'Vietnamese',
  director: 'Denis Villeneuve',
  cast_members: 'Timothee Chalamet, Zendaya',
  poster_url: 'https://cdn.example.com/posters/galaxy.jpg',
  trailer_url: 'https://cdn.example.com/trailers/galaxy',
  status: 'now_showing',
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
};

const SAMPLE_SHOWTIME_ROW = {
  id: SHOWTIME_ID,
  movie_id: MOVIE_ID,
  cinema_id: CINEMA_ID,
  screen_id: SCREEN_ID,
  format: '2D',
  starts_at: new Date('2026-12-21T12:30:00.000Z'), // 19:30 Asia/Ho_Chi_Minh (weekday evening)
  ends_at: new Date('2026-12-21T14:45:00.000Z'),
  status: 'on_sale',
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
  movie_title: 'Galaxy Odyssey',
  cinema_name: 'CineStar Vincom Dong Khoi',
  screen_name: 'Screen 01',
};

const SAMPLE_PRICING_ROW = {
  id: PRICING_RULE_ID,
  name: '2D Standard Weekday',
  cinema_id: null,
  format: '2D',
  seat_type: 'standard',
  day_type: 'weekday',
  time_slot: 'all_day',
  price_vnd: 75000,
  effective_from: '2026-01-01',
  effective_to: null,
  priority: 10,
  is_active: true,
  created_at: new Date('2026-12-01T00:00:00.000Z'),
  updated_at: new Date('2026-12-01T00:00:00.000Z'),
};

describe('Public Catalog & Showtimes API routes (Knex SQL-capture integration)', () => {
  const createdDbs: Knex[] = [];

  afterEach(async () => {
    while (createdDbs.length > 0) {
      await createdDbs.pop()?.destroy();
    }
  });

  function setupMockApp(responder: QueryResponder) {
    const { db, queries } = createMockPgKnex(responder);
    createdDbs.push(db);
    return { app: buildTestApp(db), queries };
  }

  it('GET /api/v1/cinemas returns paginated cinemas and binds city/isActive/q safely', async () => {
    const { app, queries } = setupMockApp((sql) => {
      if (sql.includes('count(*)')) {
        return [{ count: '1' }];
      }
      return [SAMPLE_CINEMA_ROW];
    });

    const res = await request(app).get(
      '/api/v1/cinemas?city=Ho%20Chi%20Minh&isActive=true&q=100%25_Vincom&page=1&pageSize=10',
    );

    expect(res.status).toBe(200);
    expect(() => PaginatedCinemasResponseSchema.parse(res.body)).not.toThrow();
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 10, totalItems: 1, totalPages: 1 });
    expect(queries).toHaveLength(2);
    expect(queries[0]?.values).toContain('%100\\%\\_Vincom%');
    expect(queries[0]?.text).toContain("ESCAPE '\\'");
  });

  it('GET /api/v1/cinemas/:cinemaId returns 200 for existing cinema and 404/400 otherwise', async () => {
    const { app } = setupMockApp((_sql, values) =>
      values[0] === CINEMA_ID ? [SAMPLE_CINEMA_ROW] : [],
    );

    const okRes = await request(app).get(`/api/v1/cinemas/${CINEMA_ID}`);
    expect(okRes.status).toBe(200);
    expect(() => CinemaSchema.parse(okRes.body)).not.toThrow();

    const notFoundRes = await request(app).get(`/api/v1/cinemas/${UNKNOWN_ID}`);
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('CINEMA_NOT_FOUND');

    const badIdRes = await request(app).get('/api/v1/cinemas/not-a-uuid');
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/cinemas/:cinemaId/screens returns screens list or 404 when cinema missing', async () => {
    const { app } = setupMockApp((sql, values) => {
      if (sql.includes('from "cinemas"')) {
        return values[0] === CINEMA_ID ? [{ id: CINEMA_ID }] : [];
      }
      return [SAMPLE_SCREEN_ROW];
    });

    const okRes = await request(app).get(`/api/v1/cinemas/${CINEMA_ID}/screens`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toHaveLength(1);
    expect(() => ScreenSchema.parse(okRes.body.data[0])).not.toThrow();

    const notFoundRes = await request(app).get(`/api/v1/cinemas/${UNKNOWN_ID}/screens`);
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('CINEMA_NOT_FOUND');
  });

  it('GET /api/v1/genres returns all genres matching GenreSchema', async () => {
    const { app } = setupMockApp(() => [{ id: GENRE_ID, name: 'Action', slug: 'action' }]);

    const res = await request(app).get('/api/v1/genres');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(() => GenreSchema.parse(res.body.data[0])).not.toThrow();
  });

  it('GET /api/v1/movies batches genre loading (no N+1) and uses whitelisted sort columns', async () => {
    const { app, queries } = setupMockApp((sql) => {
      if (sql.includes('count(*)')) {
        return [{ count: '2' }];
      }
      if (sql.includes('inner join "genres"')) {
        return [
          { movie_id: MOVIE_ID, id: GENRE_ID, name: 'Action', slug: 'action' },
          { movie_id: MOVIE_ID_2, id: GENRE_ID, name: 'Action', slug: 'action' },
        ];
      }
      return [
        SAMPLE_MOVIE_ROW,
        { ...SAMPLE_MOVIE_ROW, id: MOVIE_ID_2, title: 'Dune 2', slug: 'dune-2' },
      ];
    });

    const res = await request(app).get(
      `/api/v1/movies?status=now_showing&genreId=${GENRE_ID}&q=Odyssey&sortBy=durationMinutes&sortOrder=asc&page=1&pageSize=10`,
    );

    expect(res.status).toBe(200);
    expect(() => PaginatedMoviesResponseSchema.parse(res.body)).not.toThrow();
    expect(res.body.data).toHaveLength(2);
    // Exactly 3 queries: count + movies + 1 batched movie_genres query
    expect(queries).toHaveLength(3);
    expect(queries[1]?.text).toContain('order by "movies"."duration_minutes" asc');
    expect(queries[2]?.text).toContain('from "movie_genres"');
  });

  it('GET /api/v1/movies skips genre batch query when page is empty', async () => {
    const { app, queries } = setupMockApp((sql) =>
      sql.includes('count(*)') ? [{ count: '0' }] : [],
    );

    const res = await request(app).get('/api/v1/movies');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 },
    });
    expect(queries).toHaveLength(2);
  });

  it('GET /api/v1/movies rejects SQL injection on sortBy/sortOrder with 400 and parameterizes q', async () => {
    const { app, queries } = setupMockApp((sql) =>
      sql.includes('count(*)') ? [{ count: '0' }] : [],
    );

    const sqliSort = await request(app).get(
      '/api/v1/movies?sortBy=releaseDate;DROP%20TABLE%20movies--',
    );
    expect(sqliSort.status).toBe(400);
    expect(sqliSort.body.error.code).toBe('VALIDATION_ERROR');
    expect(queries).toHaveLength(0);

    const sqliOrder = await request(app).get(
      '/api/v1/movies?sortOrder=desc;DELETE%20FROM%20movies',
    );
    expect(sqliOrder.status).toBe(400);
    expect(queries).toHaveLength(0);

    const sqliSearch = await request(app).get("/api/v1/movies?q=' OR 1=1 --");
    expect(sqliSearch.status).toBe(200);
    expect(queries[0]?.text).not.toContain('OR 1=1');
    expect(queries[0]?.values).toContain("%' OR 1=1 --%");
  });

  it('GET /api/v1/movies/autocomplete is matched before /:movieId and validates q/limit', async () => {
    const { app, queries } = setupMockApp(() => [
      {
        id: MOVIE_ID,
        title: 'Galaxy Odyssey',
        slug: 'galaxy-odyssey',
        poster_url: 'https://cdn.example.com/posters/galaxy.jpg',
        age_rating: 'T13',
        status: 'now_showing',
      },
    ]);

    const okRes = await request(app).get('/api/v1/movies/autocomplete?q=Galaxy&limit=5');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toHaveLength(1);
    expect(() => MovieAutocompleteItemSchema.parse(okRes.body.data[0])).not.toThrow();
    expect(queries[0]?.values).toEqual(['%Galaxy%', 'Galaxy%', 5]);

    const missingQ = await request(app).get('/api/v1/movies/autocomplete');
    expect(missingQ.status).toBe(400);
    expect(missingQ.body.error.code).toBe('VALIDATION_ERROR');

    const badLimit = await request(app).get('/api/v1/movies/autocomplete?q=a&limit=21');
    expect(badLimit.status).toBe(400);
  });

  it('GET /api/v1/movies/:movieId returns 200 with genres, 404 when missing, and 400 on invalid UUID', async () => {
    const { app } = setupMockApp((sql, values) => {
      if (sql.includes('from "movie_genres"')) {
        return [{ movie_id: MOVIE_ID, id: GENRE_ID, name: 'Action', slug: 'action' }];
      }
      return values[0] === MOVIE_ID ? [SAMPLE_MOVIE_ROW] : [];
    });

    const okRes = await request(app).get(`/api/v1/movies/${MOVIE_ID}`);
    expect(okRes.status).toBe(200);
    expect(() => MovieSchema.parse(okRes.body)).not.toThrow();
    expect(okRes.body.genres).toHaveLength(1);

    const notFoundRes = await request(app).get(`/api/v1/movies/${UNKNOWN_ID}`);
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('MOVIE_NOT_FOUND');

    const badRes = await request(app).get('/api/v1/movies/invalid-id');
    expect(badRes.status).toBe(400);
  });

  it('GET /api/v1/showtimes filters by date/format/timeSlot, computes minPriceVnd without N+1, and validates sort whitelist', async () => {
    const { app, queries } = setupMockApp((sql) => {
      if (sql.includes('count(*)')) {
        return [{ count: '1' }];
      }
      if (sql.includes('from "pricing_rules"')) {
        return [SAMPLE_PRICING_ROW];
      }
      if (sql.includes('from "holidays"')) {
        return [];
      }
      return [SAMPLE_SHOWTIME_ROW];
    });

    const res = await request(app).get(
      `/api/v1/showtimes?cinemaId=${CINEMA_ID}&movieId=${MOVIE_ID}&date=2026-12-21&format=2D&timeSlot=evening&status=on_sale&sortBy=startsAt&sortOrder=asc`,
    );

    expect(res.status).toBe(200);
    expect(() => PaginatedShowtimesResponseSchema.parse(res.body)).not.toThrow();
    expect(res.body.data[0].minPriceVnd).toBe(75000);
    // 4 queries total: count + joined showtimes + batched pricing_rules + batched holidays
    expect(queries).toHaveLength(4);
    expect(queries[0]?.values).toContain('2026-12-20T17:00:00.000Z');
    expect(queries[0]?.values).toContain('2026-12-21T17:00:00.000Z');
    expect(queries[0]?.text).toContain("AT TIME ZONE 'Asia/Ho_Chi_Minh'");
    expect(queries[0]?.text).not.toContain('CURRENT_TIMESTAMP');

    const badSort = await request(app).get(
      '/api/v1/showtimes?sortBy=startsAt%20UNION%20SELECT%20*%20FROM%20users',
    );
    expect(badSort.status).toBe(400);

    const badDate = await request(app).get('/api/v1/showtimes?date=2026-99-99');
    expect(badDate.status).toBe(400);

    const badSlot = await request(app).get('/api/v1/showtimes?timeSlot=midnight');
    expect(badSlot.status).toBe(400);

    const oversizedPage = await request(app).get('/api/v1/showtimes?pageSize=101');
    expect(oversizedPage.status).toBe(400);

    const badUpcoming = await request(app).get('/api/v1/showtimes?upcomingOnly=maybe');
    expect(badUpcoming.status).toBe(400);
  });

  it('GET /api/v1/showtimes filters out started showtimes only when upcomingOnly=true', async () => {
    const { app, queries } = setupMockApp((sql) =>
      sql.includes('count(*)') ? [{ count: '0' }] : [],
    );

    const res = await request(app).get(
      `/api/v1/showtimes?cinemaId=${CINEMA_ID}&status=on_sale&upcomingOnly=true`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(queries[0]?.text).toContain('"showtimes"."starts_at" > CURRENT_TIMESTAMP');

    const defaultRes = await request(app).get(
      `/api/v1/showtimes?cinemaId=${CINEMA_ID}&status=on_sale`,
    );
    expect(defaultRes.status).toBe(200);
    expect(queries[2]?.text).not.toContain('CURRENT_TIMESTAMP');
  });

  it('GET /api/v1/showtimes supports all timeSlot branches and empty results', async () => {
    for (const slot of ['morning', 'afternoon', 'evening', 'late_night', 'all_day']) {
      const { app, queries } = setupMockApp((sql) =>
        sql.includes('count(*)') ? [{ count: '0' }] : [],
      );
      const res = await request(app).get(`/api/v1/showtimes?timeSlot=${slot}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(queries).toHaveLength(2);
    }
  });

  it('GET /api/v1/showtimes/:showtimeId returns detail or 404/400', async () => {
    const { app } = setupMockApp((sql, values) => {
      if (sql.includes('from "pricing_rules"')) {
        return [SAMPLE_PRICING_ROW];
      }
      if (sql.includes('from "holidays"')) {
        return [];
      }
      return values[0] === SHOWTIME_ID ? [SAMPLE_SHOWTIME_ROW] : [];
    });

    const okRes = await request(app).get(`/api/v1/showtimes/${SHOWTIME_ID}`);
    expect(okRes.status).toBe(200);
    expect(() => ShowtimeDetailSchema.parse(okRes.body)).not.toThrow();
    expect(okRes.body.minPriceVnd).toBe(75000);

    const notFoundRes = await request(app).get(`/api/v1/showtimes/${UNKNOWN_ID}`);
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('SHOWTIME_NOT_FOUND');

    const badRes = await request(app).get('/api/v1/showtimes/invalid');
    expect(badRes.status).toBe(400);
  });

  it('GET /api/v1/pricing-rules and GET /api/v1/concessions validate cinemaId and return DTOs', async () => {
    const { app } = setupMockApp((sql) => {
      if (sql.includes('from "pricing_rules"')) {
        return [SAMPLE_PRICING_ROW];
      }
      return [
        {
          id: CONCESSION_ID,
          cinema_id: null,
          name: 'Combo Solo',
          description: 'Popcorn and soda',
          image_url: 'https://cdn.example.com/concessions/solo.jpg',
          price_vnd: 89000,
          is_active: true,
        },
      ];
    });

    const rulesRes = await request(app).get(`/api/v1/pricing-rules?cinemaId=${CINEMA_ID}`);
    expect(rulesRes.status).toBe(200);
    expect(() => PricingRuleSchema.parse(rulesRes.body.data[0])).not.toThrow();

    const concessionsRes = await request(app).get(`/api/v1/concessions?cinemaId=${CINEMA_ID}`);
    expect(concessionsRes.status).toBe(200);
    expect(() => ConcessionItemSchema.parse(concessionsRes.body.data[0])).not.toThrow();

    const badRuleQuery = await request(app).get('/api/v1/pricing-rules?cinemaId=bad');
    expect(badRuleQuery.status).toBe(400);

    const badConcessionQuery = await request(app).get('/api/v1/concessions?cinemaId=bad');
    expect(badConcessionQuery.status).toBe(400);
  });
});
