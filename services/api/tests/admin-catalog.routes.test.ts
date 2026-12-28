import {
  CinemaSchema,
  ConcessionItemSchema,
  GenreSchema,
  MovieSchema,
  PricingRuleSchema,
  ScreenSchema,
  ScreenSeatsResponseSchema,
  SeatSchema,
} from '@ctbs/shared';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadAuthConfig, signAccessToken, type AuthConfig } from '../src/auth/index.js';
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
      const normalizedSql = cfg.text.trim().toLowerCase();
      const values = cfg.values ?? [];
      queries.push({ text: cfg.text, values });

      if (
        normalizedSql === 'begin;' ||
        normalizedSql === 'commit;' ||
        normalizedSql === 'rollback;' ||
        normalizedSql === 'begin' ||
        normalizedSql === 'commit' ||
        normalizedSql === 'rollback'
      ) {
        cb(null, { command: normalizedSql, rows: [], rowCount: 0 });
        return;
      }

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

function createPgError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function extractInsertRows(sql: string, values: unknown[]): Record<string, unknown>[] {
  const match = /^insert into "[^"]+" \(([^)]+)\) values /i.exec(sql);
  if (!match?.[1]) {
    return [];
  }
  const columns = match[1].split(',').map((col) => col.trim().replace(/^"|"$/g, ''));
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; offset < values.length; offset += columns.length) {
    const row: Record<string, unknown> = {};
    columns.forEach((col, colIndex) => {
      row[col] = values[offset + colIndex];
    });
    rows.push(row);
  }
  return rows;
}

const TEST_IDS = {
  adminUser: '10000000-0000-4000-8000-000000000001',
  customerUser: '10000000-0000-4000-8000-000000000002',
  staffUser: '10000000-0000-4000-8000-000000000003',
  managerUser: '10000000-0000-4000-8000-000000000004',
  cinemaA: '20000000-0000-4000-8000-000000000001',
  cinemaB: '20000000-0000-4000-8000-000000000002',
  screenA: '30000000-0000-4000-8000-000000000001',
  screenInUse: '30000000-0000-4000-8000-000000000002',
  genreAction: '40000000-0000-4000-8000-000000000001',
  genreSciFi: '40000000-0000-4000-8000-000000000002',
  movieA: '50000000-0000-4000-8000-000000000001',
  pricingRuleA: '60000000-0000-4000-8000-000000000001',
  concessionA: '70000000-0000-4000-8000-000000000001',
  unknownUuid: '99999999-9999-4999-8999-999999999999',
} as const;

const NOW_ISO = '2026-12-12T03:00:00.000Z';

function makeAuthConfig(): AuthConfig {
  return loadAuthConfig({
    NODE_ENV: 'test',
    JWT_SECRET: '0123456789abcdef0123456789abcdef-cinema-secret',
    JWT_ISSUER: 'cinema-ticket-booking-system',
    JWT_AUDIENCE: 'cinema-ticket-booking-web',
    CORS_ORIGIN: 'http://localhost:5173',
  });
}

function createTestEnv() {
  return parseApiEnv({
    NODE_ENV: 'test',
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    RATE_LIMIT_MAX: '1000',
  });
}

async function issueTokens(authConfig: AuthConfig) {
  const admin = await signAccessToken(
    { userId: TEST_IDS.adminUser, role: 'admin', cinemaId: null },
    authConfig,
  );
  const customer = await signAccessToken(
    { userId: TEST_IDS.customerUser, role: 'customer', cinemaId: null },
    authConfig,
  );
  const staff = await signAccessToken(
    { userId: TEST_IDS.staffUser, role: 'staff', cinemaId: TEST_IDS.cinemaA },
    authConfig,
  );
  const manager = await signAccessToken(
    { userId: TEST_IDS.managerUser, role: 'manager', cinemaId: TEST_IDS.cinemaA },
    authConfig,
  );
  const expired = await signAccessToken(
    { userId: TEST_IDS.adminUser, role: 'admin', cinemaId: null },
    authConfig,
    { now: new Date(Date.now() - 2 * 60 * 60 * 1000) },
  );
  return {
    admin: admin.token,
    customer: customer.token,
    staff: staff.token,
    manager: manager.token,
    expired: expired.token,
  };
}

describe('Admin Catalog CRUD routes (Supertest + RBAC + Zod validation)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) {
        await fn();
      }
    }
  });

  function setupApp(responder: QueryResponder) {
    const authConfig = makeAuthConfig();
    const { db, queries } = createMockPgKnex(responder);
    cleanups.push(() => db.destroy());
    const app = createApp({
      env: createTestEnv(),
      logger: createLogger({ level: 'silent' }),
      database: db,
      authConfig,
    });
    return { app, authConfig, queries };
  }

  it('rejects unauthenticated (401), expired (401), and non-admin (403) requests across all 10 admin endpoints', async () => {
    const { app, authConfig, queries } = setupApp(() => []);
    const tokens = await issueTokens(authConfig);

    const endpoints: Array<{
      method: 'get' | 'post' | 'patch' | 'put';
      path: string;
      body?: Record<string, unknown>;
    }> = [
      {
        method: 'post',
        path: '/api/v1/cinemas',
        body: {
          name: 'CGV Aeon',
          slug: 'cgv-aeon',
          address: '30 Bo Bao Tan Thang',
          city: 'Ho Chi Minh City',
        },
      },
      {
        method: 'patch',
        path: `/api/v1/cinemas/${TEST_IDS.cinemaA}`,
        body: { name: 'CGV Aeon Updated' },
      },
      {
        method: 'post',
        path: `/api/v1/cinemas/${TEST_IDS.cinemaA}/screens`,
        body: {
          name: 'Screen 1',
          supportedFormats: ['2D'],
          rowCount: 8,
          colCount: 12,
        },
      },
      {
        method: 'get',
        path: `/api/v1/screens/${TEST_IDS.screenA}/seats`,
      },
      {
        method: 'put',
        path: `/api/v1/screens/${TEST_IDS.screenA}/seats`,
        body: {
          seats: [
            {
              rowLabel: 'A',
              seatNumber: 1,
              seatCode: 'A1',
              gridRow: 0,
              gridCol: 0,
              seatType: 'standard',
            },
          ],
        },
      },
      {
        method: 'post',
        path: '/api/v1/genres',
        body: { name: 'Sci-Fi', slug: 'sci-fi' },
      },
      {
        method: 'post',
        path: '/api/v1/movies',
        body: {
          title: 'Dune: Part Two',
          slug: 'dune-part-two',
          durationMinutes: 166,
          releaseDate: '2026-12-01',
          ageRating: 'T13',
          language: 'English',
          genreIds: [TEST_IDS.genreAction],
        },
      },
      {
        method: 'patch',
        path: `/api/v1/movies/${TEST_IDS.movieA}`,
        body: { title: 'Dune Updated' },
      },
      {
        method: 'post',
        path: '/api/v1/pricing-rules',
        body: {
          name: 'Standard Weekday',
          format: '2D',
          seatType: 'standard',
          dayType: 'weekday',
          timeSlot: 'morning',
          priceVnd: 75000,
          effectiveFrom: '2026-12-01',
        },
      },
      {
        method: 'post',
        path: '/api/v1/concessions',
        body: {
          name: 'Combo Solo',
          priceVnd: 89000,
        },
      },
    ];

    for (const endpoint of endpoints) {
      const sendBody = <T extends request.Test>(req: T): T =>
        endpoint.body !== undefined ? req.send(endpoint.body) : req;

      const missingRes = await sendBody(request(app)[endpoint.method](endpoint.path));
      expect(missingRes.status).toBe(401);
      expect(missingRes.body.error.code).toBe('AUTH_MISSING_TOKEN');
      expect(missingRes.headers['cache-control']).toBe('no-store');

      const malformedRes = await sendBody(
        request(app)[endpoint.method](endpoint.path).set('Authorization', 'Bearer not-a-jwt'),
      );
      expect(malformedRes.status).toBe(401);

      const expiredRes = await sendBody(
        request(app)
          [endpoint.method](endpoint.path)
          .set('Authorization', `Bearer ${tokens.expired}`),
      );
      expect(expiredRes.status).toBe(401);

      for (const nonAdminToken of [tokens.customer, tokens.staff, tokens.manager]) {
        const forbiddenRes = await sendBody(
          request(app)
            [endpoint.method](endpoint.path)
            .set('Authorization', `Bearer ${nonAdminToken}`),
        );
        expect(forbiddenRes.status).toBe(403);
        expect(forbiddenRes.body.error.code).toBe('AUTH_FORBIDDEN_ROLE');
        expect(forbiddenRes.headers['cache-control']).toBe('no-store');
      }
    }

    expect(queries).toHaveLength(0);
  });

  it('does not block public read routes or unknown 404 routes when authConfig is enabled', async () => {
    const { app } = setupApp((sql) => {
      if (sql.includes('count(*)')) {
        return [{ total: '0' }];
      }
      return [];
    });

    const publicRes = await request(app).get('/api/v1/cinemas');
    expect(publicRes.status).toBe(200);

    const unknownRes = await request(app).get('/api/v1/nonexistent-endpoint');
    expect(unknownRes.status).toBe(404);
  });

  it('handles cinemas create/update (201/200), validation (400), not found (404), and slug conflict (409)', async () => {
    const { app, authConfig } = setupApp((sql, values) => {
      if (sql.startsWith('insert into "cinemas"')) {
        const [inserted] = extractInsertRows(sql, values);
        if (inserted?.slug === 'duplicate-slug') {
          throw createPgError('23505', 'duplicate key value violates unique constraint');
        }
        return [
          {
            id: TEST_IDS.cinemaA,
            ...inserted,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      if (sql.startsWith('update "cinemas"')) {
        const targetId = values[values.length - 1];
        if (targetId === TEST_IDS.unknownUuid) {
          return [];
        }
        if (values.includes('taken-slug')) {
          throw createPgError('23505', 'duplicate key value violates unique constraint');
        }
        return [
          {
            id: TEST_IDS.cinemaA,
            name: 'Updated Cinema',
            slug: 'updated-cinema',
            address: '100 Nguyen Hue',
            city: 'Ho Chi Minh City',
            phone: '02838229999',
            is_active: false,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      return [];
    });

    const tokens = await issueTokens(authConfig);

    const created = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'CineStar Landmark',
        slug: 'cinestar-landmark',
        address: '720A Dien Bien Phu',
        city: 'Ho Chi Minh City',
        phone: '02838221111',
      });
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(CinemaSchema.parse(created.body)).toMatchObject({
      id: TEST_IDS.cinemaA,
      slug: 'cinestar-landmark',
      isActive: true,
    });

    const conflictCreate = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Duplicate Cinema',
        slug: 'duplicate-slug',
        address: '123 Street',
        city: 'Hanoi',
      });
    expect(conflictCreate.status).toBe(409);
    expect(conflictCreate.body.error.code).toBe('CINEMA_SLUG_CONFLICT');

    const badSlug = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Invalid',
        slug: 'UPPERCASE INVALID',
        address: '123 Street',
        city: 'Hanoi',
      });
    expect(badSlug.status).toBe(400);

    const badParam = await request(app)
      .patch('/api/v1/cinemas/not-a-uuid')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'X' });
    expect(badParam.status).toBe(400);

    const emptyPatch = await request(app)
      .patch(`/api/v1/cinemas/${TEST_IDS.cinemaA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const updated = await request(app)
      .patch(`/api/v1/cinemas/${TEST_IDS.cinemaA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Updated Cinema', isActive: false });
    expect(updated.status).toBe(200);
    expect(CinemaSchema.parse(updated.body).isActive).toBe(false);

    const conflictPatch = await request(app)
      .patch(`/api/v1/cinemas/${TEST_IDS.cinemaA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ slug: 'taken-slug' });
    expect(conflictPatch.status).toBe(409);
    expect(conflictPatch.body.error.code).toBe('CINEMA_SLUG_CONFLICT');

    const notFound = await request(app)
      .patch(`/api/v1/cinemas/${TEST_IDS.unknownUuid}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Ghost' });
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('CINEMA_NOT_FOUND');
  });

  it('handles screen creation (201/400/404/409), seat read (200/400/404), and seat replacement (200/400/404/409)', async () => {
    let mockRowCount = 5;
    const { app, authConfig, queries } = setupApp((sql, values) => {
      if (sql.includes('from "cinemas"')) {
        return values[0] === TEST_IDS.cinemaA ? [{ id: TEST_IDS.cinemaA }] : [];
      }
      if (sql.startsWith('insert into "screens"')) {
        const [inserted] = extractInsertRows(sql, values);
        if (inserted?.name === 'Duplicate Screen') {
          throw createPgError('23505', 'uq_screens_cinema_name');
        }
        return [
          {
            id: TEST_IDS.screenA,
            ...inserted,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      if (sql.startsWith('update "screens"')) {
        mockRowCount = Number(values[0]);
        return [];
      }
      if (sql.includes('from "screens"')) {
        const screenId = values[0];
        if (screenId === TEST_IDS.unknownUuid) {
          return [];
        }
        return [{ id: screenId, name: 'Screen IMAX', row_count: mockRowCount, col_count: 6 }];
      }
      if (sql.startsWith('select') && sql.includes('from "seats"')) {
        return [
          {
            id: '80000000-0000-4000-8000-000000000001',
            screen_id: values[0],
            row_label: 'A',
            seat_number: 1,
            seat_code: 'A1',
            grid_row: 0,
            grid_col: 0,
            seat_type: 'standard',
            pair_group_code: null,
            is_active: true,
          },
          {
            id: '80000000-0000-4000-8000-000000000002',
            screen_id: values[0],
            row_label: 'B',
            seat_number: 1,
            seat_code: 'B1',
            grid_row: 1,
            grid_col: 0,
            seat_type: 'vip',
            pair_group_code: null,
            is_active: true,
          },
        ];
      }
      if (sql.startsWith('delete from "seats"')) {
        if (values[0] === TEST_IDS.screenInUse) {
          throw createPgError('23503', 'booking_seats_seat_id_foreign');
        }
        return [];
      }
      if (sql.startsWith('insert into "seats"')) {
        const inserted = extractInsertRows(sql, values).map((row, idx) => ({
          id: `80000000-0000-4000-8000-00000000000${idx + 1}`,
          ...row,
        }));
        // Return in reverse order to verify repository sorts deterministically by gridRow, gridCol
        return inserted.reverse();
      }
      return [];
    });

    const tokens = await issueTokens(authConfig);

    const screenCreated = await request(app)
      .post(`/api/v1/cinemas/${TEST_IDS.cinemaA}/screens`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Screen IMAX',
        supportedFormats: ['2D', 'IMAX'],
        rowCount: 5,
        colCount: 6,
      });
    expect(screenCreated.status).toBe(201);
    expect(ScreenSchema.parse(screenCreated.body).supportedFormats).toEqual(['2D', 'IMAX']);

    const screenConflict = await request(app)
      .post(`/api/v1/cinemas/${TEST_IDS.cinemaA}/screens`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Duplicate Screen',
        supportedFormats: ['2D'],
        rowCount: 5,
        colCount: 6,
      });
    expect(screenConflict.status).toBe(409);
    expect(screenConflict.body.error.code).toBe('SCREEN_NAME_CONFLICT');

    const screenCinemaMissing = await request(app)
      .post(`/api/v1/cinemas/${TEST_IDS.unknownUuid}/screens`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Room 1', rowCount: 5, colCount: 6 });
    expect(screenCinemaMissing.status).toBe(404);

    const duplicateFormat = await request(app)
      .post(`/api/v1/cinemas/${TEST_IDS.cinemaA}/screens`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Room 2', supportedFormats: ['2D', '2D'], rowCount: 5, colCount: 6 });
    expect(duplicateFormat.status).toBe(400);

    // Valid seat layout with standard + VIP + couple pair (submitted unsorted to verify sorting)
    const replaced = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'C',
            seatNumber: 2,
            seatCode: 'C2',
            gridRow: 2,
            gridCol: 1,
            seatType: 'couple',
            pairGroupCode: 'C-P1',
          },
          {
            rowLabel: 'C',
            seatNumber: 1,
            seatCode: 'C1',
            gridRow: 2,
            gridCol: 0,
            seatType: 'couple',
            pairGroupCode: 'C-P1',
          },
          {
            rowLabel: 'B',
            seatNumber: 1,
            seatCode: 'B1',
            gridRow: 1,
            gridCol: 0,
            seatType: 'vip',
          },
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data).toHaveLength(4);
    expect(replaced.body.data.map((s: { seatCode: string }) => s.seatCode)).toEqual([
      'A1',
      'B1',
      'C1',
      'C2',
    ]);
    replaced.body.data.forEach((seat: unknown) => {
      SeatSchema.parse(seat);
    });

    // Screen not found
    const missingScreen = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.unknownUuid}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(missingScreen.status).toBe(404);
    expect(missingScreen.body.error.code).toBe('SCREEN_NOT_FOUND');

    // Seats in use by bookings -> 409
    const seatsInUse = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.screenInUse}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(seatsInUse.status).toBe(409);
    expect(seatsInUse.body.error.code).toBe('SCREEN_SEATS_IN_USE');

    // Seats with active unexpired seat_holds -> 409 without deleting seats
    let hasActiveHold = true;
    const holdGuardSetup = setupApp((sql, values) => {
      if (sql.includes('from "screens"')) {
        return [{ id: values[0], name: 'Screen Hold Guard', row_count: 5, col_count: 6 }];
      }
      if (sql.includes('from "showtimes"')) {
        return [{ id: '90000000-0000-4000-8000-000000000001' }];
      }
      if (sql.includes('from "seat_holds"')) {
        return hasActiveHold ? [{ id: '91000000-0000-4000-8000-000000000001' }] : [];
      }
      if (sql.startsWith('insert into "seats"')) {
        return extractInsertRows(sql, values).map((row, idx) => ({
          id: `80000000-0000-4000-8000-00000000001${idx + 1}`,
          ...row,
        }));
      }
      return [];
    });
    const blockedByHold = await request(holdGuardSetup.app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(blockedByHold.status).toBe(409);
    expect(blockedByHold.body.error.code).toBe('SCREEN_SEATS_IN_USE');
    expect(
      holdGuardSetup.queries.some((q) => {
        const lower = q.text.toLowerCase();
        return (
          lower.includes('from "showtimes"') &&
          lower.includes('order by "id" asc') &&
          lower.includes('for update')
        );
      }),
    ).toBe(true);
    expect(
      holdGuardSetup.queries.some((q) => {
        const lower = q.text.toLowerCase();
        return lower.includes('from "seat_holds"') && lower.includes('"sh"."expires_at" >');
      }),
    ).toBe(true);
    expect(
      holdGuardSetup.queries.some((q) => q.text.toLowerCase().startsWith('delete from "seats"')),
    ).toBe(false);
    expect(holdGuardSetup.queries.some((q) => q.text.trim().toLowerCase() === 'rollback')).toBe(
      true,
    );

    // Once active holds expire (query returns empty), replacement succeeds
    hasActiveHold = false;
    const allowedAfterExpiry = await request(holdGuardSetup.app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(allowedAfterExpiry.status).toBe(200);
    expect(allowedAfterExpiry.body.data).toHaveLength(1);

    // Domain validation failures (400)
    const outOfBounds = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'Z',
            seatNumber: 1,
            seatCode: 'Z1',
            gridRow: 5,
            gridCol: 6,
            seatType: 'standard',
          },
        ],
      });
    expect(outOfBounds.status).toBe(400);
    expect(outOfBounds.body.error.details.length).toBe(2);

    const invalidCouple = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
            pairGroupCode: 'BAD',
          },
          {
            rowLabel: 'C',
            seatNumber: 1,
            seatCode: 'C1',
            gridRow: 2,
            gridCol: 0,
            seatType: 'couple',
            pairGroupCode: null,
          },
          {
            rowLabel: 'D',
            seatNumber: 1,
            seatCode: 'D1',
            gridRow: 3,
            gridCol: 0,
            seatType: 'couple',
            pairGroupCode: 'SOLO',
          },
          {
            rowLabel: 'E',
            seatNumber: 1,
            seatCode: 'E1',
            gridRow: 4,
            gridCol: 0,
            seatType: 'couple',
            pairGroupCode: 'GAP',
          },
          {
            rowLabel: 'E',
            seatNumber: 2,
            seatCode: 'E2',
            gridRow: 4,
            gridCol: 2,
            seatType: 'couple',
            pairGroupCode: 'GAP',
          },
        ],
      });
    expect(invalidCouple.status).toBe(400);
    expect(invalidCouple.body.error.details.length).toBe(4);

    // GET screen seats: 200, 400 invalid UUID, 404 not found
    const getSeatsRes = await request(app)
      .get(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(getSeatsRes.status).toBe(200);
    expect(getSeatsRes.headers['cache-control']).toBe('no-store');
    expect(ScreenSeatsResponseSchema.parse(getSeatsRes.body)).toMatchObject({
      screenId: TEST_IDS.screenA,
      name: 'Screen IMAX',
      rowCount: 5,
      colCount: 6,
    });
    expect(getSeatsRes.body.data.map((s: { seatCode: string }) => s.seatCode)).toEqual([
      'A1',
      'B1',
    ]);

    const badScreenIdRes = await request(app)
      .get('/api/v1/screens/not-a-uuid/seats')
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(badScreenIdRes.status).toBe(400);

    const missingGetSeatsRes = await request(app)
      .get(`/api/v1/screens/${TEST_IDS.unknownUuid}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`);
    expect(missingGetSeatsRes.status).toBe(404);
    expect(missingGetSeatsRes.body.error.code).toBe('SCREEN_NOT_FOUND');

    // PUT with optional rowCount: 10 updates screens.row_count inside transaction before validating seats
    const invalidRowCountRes = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        rowCount: 31,
        seats: [
          {
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(invalidRowCountRes.status).toBe(400);

    const expandedRes = await request(app)
      .put(`/api/v1/screens/${TEST_IDS.screenA}/seats`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        rowCount: 10,
        seats: [
          {
            rowLabel: 'I',
            seatNumber: 1,
            seatCode: 'I1',
            gridRow: 8,
            gridCol: 0,
            seatType: 'standard',
          },
          {
            rowLabel: 'J',
            seatNumber: 1,
            seatCode: 'J1',
            gridRow: 9,
            gridCol: 0,
            seatType: 'standard',
          },
        ],
      });
    expect(expandedRes.status).toBe(200);
    expect(queries.some((q) => q.text.toLowerCase().startsWith('update "screens"'))).toBe(true);
    expect(expandedRes.body.data.map((s: { seatCode: string }) => s.seatCode)).toEqual([
      'I1',
      'J1',
    ]);
  });

  it('handles genres, movies, pricing rules, and concessions CRUD plus 400/404/409', async () => {
    const { app, authConfig } = setupApp((sql, values) => {
      if (sql.startsWith('insert into "genres"')) {
        const [inserted] = extractInsertRows(sql, values);
        if (inserted?.slug === 'action') {
          throw createPgError('23505', 'genres_slug_unique');
        }
        return [{ id: TEST_IDS.genreAction, ...inserted }];
      }
      if (sql.includes('from "genres"') && !sql.includes('movie_genres')) {
        return values
          .filter((id) => id === TEST_IDS.genreAction || id === TEST_IDS.genreSciFi)
          .map((id) => ({
            id,
            name: id === TEST_IDS.genreAction ? 'Action' : 'Sci-Fi',
            slug: id === TEST_IDS.genreAction ? 'action' : 'sci-fi',
          }));
      }
      if (sql.startsWith('insert into "movies"')) {
        const [inserted] = extractInsertRows(sql, values);
        if (inserted?.slug === 'duplicate-movie') {
          throw createPgError('23505', 'movies_slug_unique');
        }
        return [
          {
            id: TEST_IDS.movieA,
            ...inserted,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      if (sql.includes('from "movies"')) {
        if (values[0] === TEST_IDS.unknownUuid) {
          return [];
        }
        return [
          {
            id: TEST_IDS.movieA,
            title: 'Dune: Part Two',
            slug: 'dune-part-two',
            synopsis: 'Sci-fi epic',
            duration_minutes: 166,
            release_date: '2026-12-01',
            end_date: '2026-12-31',
            age_rating: 'T13',
            language: 'English',
            subtitle: 'Vietnamese',
            director: 'Denis Villeneuve',
            cast_members: null,
            poster_url: null,
            trailer_url: null,
            status: 'now_showing',
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      if (sql.startsWith('update "movies"')) {
        if (values.includes('taken-movie-slug')) {
          throw createPgError('23505', 'movies_slug_unique');
        }
        return [
          {
            id: TEST_IDS.movieA,
            title: 'Dune: Part Two Director Cut',
            slug: 'dune-part-two',
            synopsis: 'Sci-fi epic',
            duration_minutes: 166,
            release_date: '2026-12-01',
            end_date: '2026-12-31',
            age_rating: 'T13',
            language: 'English',
            subtitle: 'Vietnamese',
            director: 'Denis Villeneuve',
            cast_members: null,
            poster_url: null,
            trailer_url: null,
            status: 'now_showing',
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      if (sql.includes('from "movie_genres"')) {
        return [{ id: TEST_IDS.genreAction, name: 'Action', slug: 'action' }];
      }
      if (sql.includes('from "cinemas"')) {
        return values[0] === TEST_IDS.cinemaA ? [{ id: TEST_IDS.cinemaA }] : [];
      }
      if (sql.startsWith('insert into "pricing_rules"')) {
        const [inserted] = extractInsertRows(sql, values);
        return [
          {
            id: TEST_IDS.pricingRuleA,
            ...inserted,
            created_at: NOW_ISO,
            updated_at: NOW_ISO,
          },
        ];
      }
      if (sql.startsWith('insert into "concession_items"')) {
        const [inserted] = extractInsertRows(sql, values);
        return [
          {
            id: TEST_IDS.concessionA,
            ...inserted,
          },
        ];
      }
      return [];
    });

    const tokens = await issueTokens(authConfig);

    // Genres
    const genreCreated = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Sci-Fi', slug: 'sci-fi' });
    expect(genreCreated.status).toBe(201);
    expect(GenreSchema.parse(genreCreated.body).slug).toBe('sci-fi');

    const genreConflict = await request(app)
      .post('/api/v1/genres')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ name: 'Action', slug: 'action' });
    expect(genreConflict.status).toBe(409);
    expect(genreConflict.body.error.code).toBe('GENRE_CONFLICT');

    // Movies POST
    const movieCreated = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        title: 'Dune: Part Two',
        slug: 'dune-part-two',
        durationMinutes: 166,
        releaseDate: '2026-12-01',
        endDate: '2026-12-31',
        ageRating: 'T13',
        language: 'English',
        status: 'now_showing',
        genreIds: [TEST_IDS.genreAction, TEST_IDS.genreAction],
      });
    expect(movieCreated.status).toBe(201);
    expect(MovieSchema.parse(movieCreated.body).genres).toHaveLength(1);

    const unknownGenre = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        title: 'Unknown Genre Film',
        slug: 'unknown-genre-film',
        durationMinutes: 100,
        releaseDate: '2026-12-01',
        ageRating: 'P',
        language: 'Vietnamese',
        genreIds: [TEST_IDS.unknownUuid],
      });
    expect(unknownGenre.status).toBe(400);
    expect(unknownGenre.body.error.code).toBe('INVALID_GENRE_IDS');

    const movieSlugConflict = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        title: 'Dup',
        slug: 'duplicate-movie',
        durationMinutes: 100,
        releaseDate: '2026-12-01',
        ageRating: 'P',
        language: 'Vietnamese',
        genreIds: [TEST_IDS.genreAction],
      });
    expect(movieSlugConflict.status).toBe(409);
    expect(movieSlugConflict.body.error.code).toBe('MOVIE_SLUG_CONFLICT');

    // Movies PATCH (with and without genreIds, partial date validation, 404, 409)
    const movieUpdatedNoGenres = await request(app)
      .patch(`/api/v1/movies/${TEST_IDS.movieA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ title: 'Dune: Part Two Director Cut' });
    expect(movieUpdatedNoGenres.status).toBe(200);
    expect(MovieSchema.parse(movieUpdatedNoGenres.body).genres).toHaveLength(1);

    const movieUpdatedWithGenres = await request(app)
      .patch(`/api/v1/movies/${TEST_IDS.movieA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        title: 'Dune: Part Two Director Cut',
        genreIds: [TEST_IDS.genreAction, TEST_IDS.genreSciFi],
      });
    expect(movieUpdatedWithGenres.status).toBe(200);
    expect(MovieSchema.parse(movieUpdatedWithGenres.body).genres).toHaveLength(2);

    const invalidPartialEndDate = await request(app)
      .patch(`/api/v1/movies/${TEST_IDS.movieA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ endDate: '2026-11-30' });
    expect(invalidPartialEndDate.status).toBe(400);

    const invalidPartialReleaseDate = await request(app)
      .patch(`/api/v1/movies/${TEST_IDS.movieA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ releaseDate: '2027-01-05' });
    expect(invalidPartialReleaseDate.status).toBe(400);

    const moviePatchConflict = await request(app)
      .patch(`/api/v1/movies/${TEST_IDS.movieA}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ slug: 'taken-movie-slug' });
    expect(moviePatchConflict.status).toBe(409);

    const movieNotFound = await request(app)
      .patch(`/api/v1/movies/${TEST_IDS.unknownUuid}`)
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({ title: 'Missing' });
    expect(movieNotFound.status).toBe(404);
    expect(movieNotFound.body.error.code).toBe('MOVIE_NOT_FOUND');

    // Pricing Rules (global + cinema-scoped + 404 cinema + 400 dates)
    const globalRule = await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: '2D Standard Weekday',
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'morning',
        priceVnd: 70000,
        effectiveFrom: '2026-12-01',
      });
    expect(globalRule.status).toBe(201);
    expect(PricingRuleSchema.parse(globalRule.body).cinemaId).toBeNull();

    const cinemaRule = await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'IMAX Couple Weekend',
        cinemaId: TEST_IDS.cinemaA,
        format: 'IMAX',
        seatType: 'couple',
        dayType: 'weekend',
        timeSlot: 'evening',
        priceVnd: 320000,
        effectiveFrom: '2026-12-01',
        effectiveTo: '2027-01-31',
        priority: 20,
      });
    expect(cinemaRule.status).toBe(201);
    expect(PricingRuleSchema.parse(cinemaRule.body).cinemaId).toBe(TEST_IDS.cinemaA);

    const pricingMissingCinema = await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Missing Cinema',
        cinemaId: TEST_IDS.unknownUuid,
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'all_day',
        priceVnd: 80000,
        effectiveFrom: '2026-12-01',
      });
    expect(pricingMissingCinema.status).toBe(404);

    const pricingInvalidDates = await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Bad Dates',
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'all_day',
        priceVnd: 80000,
        effectiveFrom: '2026-12-10',
        effectiveTo: '2026-12-01',
      });
    expect(pricingInvalidDates.status).toBe(400);

    // Concessions (global + cinema-scoped + 404 cinema + 400 validation)
    const globalConcession = await request(app)
      .post('/api/v1/concessions')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Combo Solo',
        description: '1 Popcorn + 1 Soda',
        imageUrl: 'https://cdn.example.com/combo-solo.jpg',
        priceVnd: 89000,
      });
    expect(globalConcession.status).toBe(201);
    expect(ConcessionItemSchema.parse(globalConcession.body).cinemaId).toBeNull();

    const cinemaConcession = await request(app)
      .post('/api/v1/concessions')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        cinemaId: TEST_IDS.cinemaA,
        name: 'VIP Lounge Combo',
        priceVnd: 159000,
      });
    expect(cinemaConcession.status).toBe(201);
    expect(ConcessionItemSchema.parse(cinemaConcession.body).cinemaId).toBe(TEST_IDS.cinemaA);

    const concessionMissingCinema = await request(app)
      .post('/api/v1/concessions')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        cinemaId: TEST_IDS.unknownUuid,
        name: 'Missing Cinema Combo',
        priceVnd: 50000,
      });
    expect(concessionMissingCinema.status).toBe(404);

    const badConcession = await request(app)
      .post('/api/v1/concessions')
      .set('Authorization', `Bearer ${tokens.admin}`)
      .send({
        name: 'Bad Combo',
        imageUrl: 'not-a-url',
        priceVnd: -10,
      });
    expect(badConcession.status).toBe(400);
  });
});
