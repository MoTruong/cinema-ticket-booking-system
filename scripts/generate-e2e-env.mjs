import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const outPath = resolve(process.cwd(), process.argv[2] ?? '.env.e2e');

const randomHex = (bytes = 24) => randomBytes(bytes).toString('hex');
const escapePem = (pem) => pem.trim().replace(/\r?\n/g, '\\n');

const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const postgresPort = process.env.E2E_POSTGRES_PORT ?? '15432';
const mailpitUiPort = process.env.E2E_MAILPIT_UI_PORT ?? '18025';
const apiPort = process.env.E2E_API_PORT ?? '13000';
const paymentPort = process.env.E2E_PAYMENT_PORT ?? '13001';
const notificationPort = process.env.E2E_NOTIFICATION_PORT ?? '13002';
const webPort = process.env.E2E_WEB_PORT ?? '15173';

const postgresPassword = randomHex(16);
const apiDbPassword = randomHex(16);
const paymentDbPassword = randomHex(16);
const notificationDbPassword = randomHex(16);
const seedDemoPassword = `E2eDemo!${randomHex(8)}`;

const lines = [
  '# Auto-generated isolated E2E environment (do not commit)',
  'COMPOSE_PROJECT_NAME=cinema-e2e',
  'NODE_ENV=test',
  'LOG_LEVEL=info',
  'TZ=Asia/Ho_Chi_Minh',
  `CORS_ORIGIN=http://localhost:${webPort}`,
  '',
  'DB_SSL=false',
  'DB_POOL_MIN=2',
  'DB_POOL_MAX=10',
  'DB_STATEMENT_TIMEOUT_MS=5000',
  '',
  'POSTGRES_USER=postgres',
  `POSTGRES_PASSWORD=${postgresPassword}`,
  'POSTGRES_DB=postgres',
  `POSTGRES_PORT=${postgresPort}`,
  '',
  'API_DB_USER=api_user',
  `API_DB_PASSWORD=${apiDbPassword}`,
  'API_DB_NAME=cinema_api',
  'API_TEST_DB_NAME=cinema_api_test',
  `API_DATABASE_URL=postgresql://api_user:${apiDbPassword}@postgres:5432/cinema_api`,
  `API_TEST_DATABASE_URL=postgresql://api_user:${apiDbPassword}@postgres:5432/cinema_api_test`,
  '',
  'PAYMENT_DB_USER=payment_user',
  `PAYMENT_DB_PASSWORD=${paymentDbPassword}`,
  'PAYMENT_DB_NAME=cinema_payment',
  'PAYMENT_TEST_DB_NAME=cinema_payment_test',
  `PAYMENT_DATABASE_URL=postgresql://payment_user:${paymentDbPassword}@postgres:5432/cinema_payment`,
  `PAYMENT_TEST_DATABASE_URL=postgresql://payment_user:${paymentDbPassword}@postgres:5432/cinema_payment_test`,
  '',
  'NOTIFICATION_DB_USER=notification_user',
  `NOTIFICATION_DB_PASSWORD=${notificationDbPassword}`,
  'NOTIFICATION_DB_NAME=cinema_notification',
  'NOTIFICATION_TEST_DB_NAME=cinema_notification_test',
  `NOTIFICATION_DATABASE_URL=postgresql://notification_user:${notificationDbPassword}@postgres:5432/cinema_notification`,
  `NOTIFICATION_TEST_DATABASE_URL=postgresql://notification_user:${notificationDbPassword}@postgres:5432/cinema_notification_test`,
  '',
  `WEB_PORT=${webPort}`,
  `API_PORT=${apiPort}`,
  `PAYMENT_PORT=${paymentPort}`,
  `NOTIFICATION_PORT=${notificationPort}`,
  `VITE_API_BASE_URL=http://localhost:${apiPort}/api/v1`,
  `API_SERVICE_URL=http://api:${apiPort}`,
  `PAYMENT_SERVICE_URL=http://payment:${paymentPort}`,
  `PAYMENT_PUBLIC_URL=http://localhost:${paymentPort}`,
  'PAYMENT_HTTP_TIMEOUT_MS=5000',
  `NOTIFICATION_SERVICE_URL=http://notification:${notificationPort}`,
  'NOTIFICATION_TIMEOUT_MS=5000',
  'JSON_BODY_LIMIT=100kb',
  '',
  `JWT_SECRET=${randomHex(32)}`,
  'JWT_ISSUER=cinema-ticket-booking-system',
  'JWT_AUDIENCE=cinema-ticket-booking-web',
  'JWT_ACCESS_TTL_SECONDS=900',
  'REFRESH_TOKEN_TTL_DAYS=7',
  'AUTH_COOKIE_NAME=ctbs_refresh_token',
  'AUTH_COOKIE_PATH=/api/v1/auth',
  'AUTH_COOKIE_SECURE=false',
  'AUTH_COOKIE_SAME_SITE=strict',
  'AUTH_LOGIN_RATE_LIMIT_MAX=60',
  'RATE_LIMIT_MAX=2000',
  `BOOKING_GUEST_MANAGE_TOKEN_SECRET=${randomHex(32)}`,
  `INTERNAL_API_KEY=${randomHex(24)}`,
  `PAYMENT_WEBHOOK_SECRET=${randomHex(32)}`,
  `PAYMENT_CHECKOUT_TOKEN_SECRET=${randomHex(32)}`,
  `PAYMENT_CHECKOUT_ORIGINS=http://localhost:${webPort}`,
  'PAYMENT_CHECKOUT_RATE_LIMIT=20',
  'PAYMENT_WEBHOOK_MAX_AGE_SECONDS=300',
  'PAYMENT_WEBHOOK_TIMEOUT_MS=3000',
  'PAYMENT_SESSION_TTL_SECONDS=900',
  `SERVICE_TOKEN_PRIVATE_KEY=${escapePem(privateKey)}`,
  `SERVICE_TOKEN_PUBLIC_KEY=${escapePem(publicKey)}`,
  'SERVICE_TOKEN_ISSUER=core-api',
  'SERVICE_TOKEN_AUDIENCE=notification',
  'SEED_DEMO_DATA=true',
  `SEED_DEMO_PASSWORD=${seedDemoPassword}`,
  '',
  'SMTP_HOST=mailpit',
  'SMTP_PORT=1025',
  'SMTP_SECURE=false',
  'SMTP_USER=',
  'SMTP_PASSWORD=',
  'SMTP_FROM=no-reply@cinema.local',
  `MAILPIT_UI_PORT=${mailpitUiPort}`,
  `E2E_BASE_URL=http://localhost:${webPort}`,
  `MAILPIT_API_URL=http://127.0.0.1:${mailpitUiPort}`,
  '',
];

writeFileSync(outPath, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });
process.stdout.write(`Generated isolated E2E env file at ${outPath} (secrets redacted).\n`);
