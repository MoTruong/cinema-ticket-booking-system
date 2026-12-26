import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument, OPENAPI_SPEC_VERSION } from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedRoot = path.resolve(__dirname, '..');

interface OpenApiOperation {
  operationId?: string;
  summary?: string;
  tags?: string[];
  security?: Array<Record<string, string[]>>;
  responses?: Record<string, unknown>;
}

describe('OpenAPI 3.1.0 specification generator', () => {
  const doc = buildOpenApiDocument();

  it('generates valid OpenAPI 3.1.0 metadata, servers, and tags', () => {
    expect(doc.openapi).toBe(OPENAPI_SPEC_VERSION);
    expect(doc.info.title).toBe('Cinema Ticket Booking System — Core API');
    expect(doc.info.license?.name).toBe('MIT');
    expect(doc.servers?.[0]?.url).toBe('/');
    expect(doc.tags?.map((tag) => tag.name)).toEqual([
      'System',
      'Auth',
      'Cinemas',
      'Movies',
      'Showtimes',
      'Bookings',
      'Reports',
      'Webhooks',
    ]);
  });

  it('registers BearerAuth, RefreshCookieAuth, and WebhookHmacAuth security schemes', () => {
    const securitySchemes = doc.components?.securitySchemes ?? {};
    expect(securitySchemes).toHaveProperty('BearerAuth');
    expect(securitySchemes).toHaveProperty('RefreshCookieAuth');
    expect(securitySchemes).toHaveProperty('WebhookHmacAuth');
  });

  it('registers core REST API paths across all domain modules', () => {
    const paths = Object.keys(doc.paths ?? {});
    expect(paths).toEqual(
      expect.arrayContaining([
        '/health',
        '/api/v1/auth/register',
        '/api/v1/auth/login',
        '/api/v1/auth/refresh',
        '/api/v1/auth/logout',
        '/api/v1/users',
        '/api/v1/users/{userId}',
        '/api/v1/cinemas',
        '/api/v1/screens/{screenId}/seats',
        '/api/v1/movies',
        '/api/v1/movies/autocomplete',
        '/api/v1/showtimes',
        '/api/v1/showtimes/{showtimeId}/seats',
        '/api/v1/showtimes/{showtimeId}/attendees',
        '/api/v1/seat-holds',
        '/api/v1/bookings',
        '/api/v1/bookings/lookup',
        '/api/v1/tickets/check-in',
        '/api/v1/reports/revenue',
        '/api/v1/reports/occupancy',
        '/api/v1/internal/webhooks/payment',
      ]),
    );
  });

  it('assigns unique operationIds, tags, summary, and explicit security to every operation', () => {
    const operationIds = new Set<string>();
    const paths = (doc.paths ?? {}) as Record<string, Record<string, OpenApiOperation>>;

    for (const [routePath, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        expect(
          operation.operationId,
          `${method.toUpperCase()} ${routePath} operationId`,
        ).toBeTruthy();
        expect(
          operationIds.has(operation.operationId!),
          `Duplicate operationId: ${operation.operationId}`,
        ).toBe(false);
        operationIds.add(operation.operationId!);

        expect(operation.summary, `${method.toUpperCase()} ${routePath} summary`).toBeTruthy();
        expect(operation.tags?.length, `${method.toUpperCase()} ${routePath} tags`).toBeGreaterThan(
          0,
        );
        expect(
          Array.isArray(operation.security),
          `${method.toUpperCase()} ${routePath} explicit security`,
        ).toBe(true);
      }
    }
  });

  it('enforces pagination pageSize <= 100 on paginated query parameters', () => {
    const moviesGet = doc.paths?.['/api/v1/movies']?.get as
      { parameters?: Array<{ name: string; schema?: { maximum?: number } }> } | undefined;
    const pageSizeParam = moviesGet?.parameters?.find((param) => param.name === 'pageSize');
    expect(pageSizeParam?.schema?.maximum).toBe(100);

    const usersGet = doc.paths?.['/api/v1/users']?.get as
      { parameters?: Array<{ name: string; schema?: { maximum?: number } }> } | undefined;
    const usersPageSizeParam = usersGet?.parameters?.find((param) => param.name === 'pageSize');
    expect(usersPageSizeParam?.schema?.maximum).toBe(100);

    const attendeesGet = doc.paths?.['/api/v1/showtimes/{showtimeId}/attendees']?.get as
      { parameters?: Array<{ name: string; schema?: { maximum?: number } }> } | undefined;
    const attendeePageSizeParam = attendeesGet?.parameters?.find(
      (param) => param.name === 'pageSize',
    );
    expect(attendeePageSizeParam?.schema?.maximum).toBe(100);
  });

  it('requires showtimeId and ticketQrCode on CheckInTicketRequest and documents 422/429 responses', () => {
    const checkInRequestSchema = doc.components?.schemas?.CheckInTicketRequest as
      { required?: string[] } | undefined;
    expect(checkInRequestSchema?.required).toEqual(
      expect.arrayContaining(['showtimeId', 'ticketQrCode']),
    );

    const checkInPost = doc.paths?.['/api/v1/tickets/check-in']?.post as
      OpenApiOperation | undefined;
    expect(checkInPost?.responses).toHaveProperty('422');
    expect(checkInPost?.responses).toHaveProperty('429');
  });

  it('requires canManage and excludes raw PII fields on PublicBookingLookupResponse', () => {
    const lookupSchema = doc.components?.schemas?.PublicBookingLookupResponse as
      { required?: string[]; properties?: Record<string, unknown> } | undefined;
    expect(lookupSchema?.required).toContain('canManage');
    expect(lookupSchema?.properties).not.toHaveProperty('customerName');
    expect(lookupSchema?.properties).not.toHaveProperty('customerEmail');
    expect(lookupSchema?.properties).not.toHaveProperty('customerPhone');
  });

  it('registers GET /api/v1/screens/{screenId}/seats and optional rowCount on ReplaceScreenSeatsRequest', () => {
    const getOp = doc.paths?.['/api/v1/screens/{screenId}/seats']?.get as
      OpenApiOperation | undefined;
    expect(getOp?.operationId).toBe('getScreenSeats');
    expect(getOp?.responses).toHaveProperty('200');
    expect(getOp?.responses).toHaveProperty('404');

    const putOp = doc.paths?.['/api/v1/screens/{screenId}/seats']?.put as
      OpenApiOperation | undefined;
    expect(putOp?.responses).toHaveProperty('409');

    const replaceSchema = doc.components?.schemas?.ReplaceScreenSeatsRequest as
      { required?: string[]; properties?: Record<string, unknown> } | undefined;
    expect(replaceSchema?.properties).toHaveProperty('rowCount');
    expect(replaceSchema?.required ?? []).not.toContain('rowCount');
  });

  it('never leaks passwordHash, tokenHash, or guestManageTokenHash in component schemas', () => {
    const serializedSchemas = JSON.stringify(doc.components?.schemas ?? {});
    const forbiddenKeys = [
      'passwordHash',
      'password_hash',
      'tokenHash',
      'token_hash',
      'guestManageTokenHash',
      'guest_manage_token_hash',
    ];
    for (const key of forbiddenKeys) {
      expect(serializedSchemas).not.toContain(`"${key}"`);
    }
  });

  it('keeps src/index.ts browser-safe with zero Node built-in imports', async () => {
    const sourceFiles = [
      'src/index.ts',
      'src/zod.ts',
      'src/openapi/index.ts',
      'src/openapi/generator.ts',
      'src/openapi/registry.ts',
      'src/schemas/internal.ts',
    ];

    for (const relPath of sourceFiles) {
      const content = await fs.readFile(path.join(sharedRoot, relPath), 'utf8');
      expect(content).not.toMatch(/from\s+['"]node:/);
    }
  });

  it('keeps committed packages/shared/openapi.json in exact sync with buildOpenApiDocument()', async () => {
    const raw = await fs.readFile(path.join(sharedRoot, 'openapi.json'), 'utf8');
    const committedSpec = JSON.parse(raw) as unknown;
    const generatedSpec = JSON.parse(JSON.stringify(doc)) as unknown;
    expect(committedSpec).toEqual(generatedSpec);
  });
});
