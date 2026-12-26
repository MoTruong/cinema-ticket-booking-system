import { generateKeyPairSync, randomBytes } from 'node:crypto';

const randomHex = (bytes = 32) => randomBytes(bytes).toString('hex');
const escapePem = (pem) => pem.trim().replace(/\r?\n/g, '\\n');

const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const lines = [
  '# Fresh Cloud Preview secrets — paste into Render Environment Variables (do NOT commit)',
  `JWT_SECRET=${randomHex(32)}`,
  `INTERNAL_API_KEY=${randomHex(24)}`,
  `PAYMENT_WEBHOOK_SECRET=${randomHex(32)}`,
  `PAYMENT_CHECKOUT_TOKEN_SECRET=${randomHex(32)}`,
  `BOOKING_GUEST_MANAGE_TOKEN_SECRET=${randomHex(32)}`,
  `SEED_DEMO_PASSWORD=AuraDemo!${randomHex(8)}`,
  `SERVICE_TOKEN_PRIVATE_KEY=${escapePem(privateKey)}`,
  `SERVICE_TOKEN_PUBLIC_KEY=${escapePem(publicKey)}`,
  '',
];

process.stdout.write(lines.join('\n'));
