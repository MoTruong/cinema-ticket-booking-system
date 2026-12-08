import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { createOpenApiRegistry } from './registry.js';

export const OPENAPI_SPEC_VERSION = '3.1.0';

export interface BuildOpenApiDocumentOptions {
  version?: string;
  serverUrl?: string;
}

/**
 * Generate the complete OpenAPI 3.1.0 document from the shared Zod 4 registry.
 */
export function buildOpenApiDocument(options: BuildOpenApiDocumentOptions = {}) {
  const registry = createOpenApiRegistry();
  const generator = new OpenApiGeneratorV31(registry.definitions);

  return generator.generateDocument({
    openapi: OPENAPI_SPEC_VERSION,
    info: {
      title: 'Cinema Ticket Booking System — Core API',
      version: options.version ?? '0.1.0',
      description:
        'Shared OpenAPI 3.1.0 specification generated automatically from @ctbs/shared Zod 4 schemas.',
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT',
      },
    },
    servers: [
      {
        url: options.serverUrl ?? '/',
        description: 'Current API server',
      },
    ],
    tags: [
      { name: 'System', description: 'Service health and operational status' },
      { name: 'Auth', description: 'Authentication, token rotation, and user profile' },
      { name: 'Cinemas', description: 'Cinema locations, screening rooms, and seat layouts' },
      { name: 'Movies', description: 'Genres, movie catalog, and autocomplete search' },
      { name: 'Showtimes', description: 'Showtime schedules, seat maps, pricing, and concessions' },
      { name: 'Bookings', description: 'Seat holds, checkout, ticket lookup, and QR check-in' },
      { name: 'Reports', description: 'Revenue and seat occupancy analytics' },
      { name: 'Webhooks', description: 'Internal server-to-server HMAC-signed webhook receivers' },
    ],
  });
}

export type GeneratedOpenApiDocument = ReturnType<typeof buildOpenApiDocument>;
