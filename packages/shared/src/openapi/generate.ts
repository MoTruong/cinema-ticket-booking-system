import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOpenApiDocument } from './generator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.resolve(__dirname, '../../openapi.json');

async function main(): Promise<void> {
  const document = buildOpenApiDocument();
  const content = `${JSON.stringify(document, null, 2)}\n`;
  await fs.writeFile(outputPath, content, 'utf8');
  process.stdout.write(`Generated OpenAPI ${document.openapi} specification at ${outputPath}\n`);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? (err.stack ?? err.message) : String(err);
  process.stderr.write(`Failed to generate OpenAPI specification: ${message}\n`);
  process.exitCode = 1;
});
