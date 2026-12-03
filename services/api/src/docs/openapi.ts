import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface OpenApiDocument {
  openapi: `3.1.${string}`;
  info: {
    title: string;
    version: string;
    description?: string;
    license?: {
      name: string;
    };
  };
  servers?: Array<{
    url: string;
    description?: string;
  }>;
  tags?: Array<{
    name: string;
    description?: string;
  }>;
  paths: Record<string, unknown>;
  components?: {
    schemas?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface BuildDefaultOpenApiOptions {
  version?: string;
  serverUrl?: string;
}

function isValidOpenApi31Document(value: unknown): value is OpenApiDocument {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.openapi === 'string' &&
    record.openapi.startsWith('3.1') &&
    typeof record.info === 'object' &&
    record.info !== null &&
    typeof record.paths === 'object' &&
    record.paths !== null
  );
}

/**
 * Build the baseline OpenAPI 3.1.0 specification for the API service skeleton.
 */
export function buildDefaultOpenApiDocument(
  options: BuildDefaultOpenApiOptions = {},
): OpenApiDocument {
  const version = options.version ?? '0.1.0';
  const serverUrl = options.serverUrl ?? '/';

  return {
    openapi: '3.1.0',
    info: {
      title: 'Cinema Ticket Booking System — Core API',
      version,
      description:
        'Core REST API for Cinema Ticket Booking System (auth, cinemas, movies, showtimes, seat holds, bookings, check-in, reports).',
      license: {
        name: 'MIT',
      },
    },
    servers: [
      {
        url: serverUrl,
        description: 'Current API server',
      },
    ],
    tags: [
      {
        name: 'System',
        description: 'Service health and operational endpoints',
      },
    ],
    paths: {
      '/health': {
        get: {
          tags: ['System'],
          summary: 'Health check',
          description: 'Verify API process readiness and PostgreSQL connectivity.',
          operationId: 'getApiHealth',
          responses: {
            '200': {
              description: 'Service is healthy and ready to handle requests.',
              headers: {
                'X-Request-Id': {
                  description: 'Request correlation ID',
                  schema: { type: 'string' },
                },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/HealthResponse' },
                },
              },
            },
            '503': {
              description: 'Service dependency (PostgreSQL) is unavailable.',
              headers: {
                'X-Request-Id': {
                  description: 'Request correlation ID',
                  schema: { type: 'string' },
                },
              },
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/HealthResponse' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        HealthResponse: {
          type: 'object',
          required: ['status', 'service', 'version', 'uptimeSeconds', 'timestamp', 'checks'],
          properties: {
            status: { type: 'string', enum: ['ok', 'unavailable'] },
            service: { type: 'string', example: '@ctbs/api' },
            version: { type: 'string', example: version },
            uptimeSeconds: { type: 'integer', minimum: 0 },
            timestamp: { type: 'string', format: 'date-time' },
            checks: {
              type: 'object',
              required: ['database'],
              properties: {
                database: { type: 'string', enum: ['ok', 'error', 'skipped'] },
              },
            },
          },
        },
        ErrorResponse: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
            requestId: { type: 'string' },
          },
        },
      },
    },
  };
}

function readOpenApiJsonFile(filePath: string): OpenApiDocument {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (!isValidOpenApi31Document(parsed)) {
    throw new Error(`Invalid OpenAPI 3.1 specification at ${filePath}`);
  }
  return parsed;
}

/**
 * Load an OpenAPI 3.1 specification from an explicit path, shared generated artifacts,
 * or fall back to the built-in baseline specification.
 */
export function loadOpenApiDocument(specPath?: string): OpenApiDocument {
  if (specPath !== undefined) {
    const resolved = path.resolve(specPath);
    return readOpenApiJsonFile(resolved);
  }

  const repoRoot = path.resolve(__dirname, '../../../..');
  const candidatePaths = [
    path.join(repoRoot, 'packages/shared/dist/openapi.json'),
    path.join(repoRoot, 'packages/shared/openapi.json'),
  ];

  for (const candidate of candidatePaths) {
    if (fs.existsSync(candidate)) {
      return readOpenApiJsonFile(candidate);
    }
  }

  return buildDefaultOpenApiDocument();
}

/**
 * Mount Swagger UI at / and the raw OpenAPI JSON document at /openapi.json.
 */
export function createDocsRouter(spec: OpenApiDocument): Router {
  const router = Router();

  router.get('/openapi.json', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.status(200).json(spec);
  });

  router.use(
    '/',
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      explorer: false,
      customSiteTitle: 'Cinema Ticket Booking API Docs',
      swaggerOptions: {
        persistAuthorization: true,
      },
    }),
  );

  return router;
}

