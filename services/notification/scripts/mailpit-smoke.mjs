// Run via stdin in the Notification container, from its /app working directory.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { createMailer, parseNotificationEnv } from './services/notification/dist/index.js';

const { nodeEnv, port, smtp } = parseNotificationEnv();
assert.equal(nodeEnv, 'development');
assert.equal(smtp.host, 'mailpit');
assert.equal(smtp.port, 1025);
assert.equal(smtp.secure, false);
assert.equal(smtp.auth, undefined);

const health = await fetch(`http://127.0.0.1:${port}/health`, {
  signal: AbortSignal.timeout(8000),
});
assert.equal(health.status, 200);
assert.deepEqual(await health.json(), { status: 'ok', service: '@ctbs/notification' });
process.stdout.write('GET /health: HTTP 200\n');

const mailer = createMailer(smtp);
await mailer.verify();
process.stdout.write('Nodemailer SMTP verification: passed (mailpit:1025)\n');

const to = 'recipient@example.test';
const subject = `SCRUM-21 Mailpit smoke ${randomUUID()}`;
const text = 'SMTP delivery smoke test for Notification Service.';
const { messageId } = await mailer.send({ to, subject, text });
const api = 'http://mailpit:8025/api/v1';
async function get(path) {
  const response = await fetch(api + path, { signal: AbortSignal.timeout(3000) });
  assert.equal(response.status, 200);
  return response.json();
}

let match;
for (let attempt = 0; attempt < 10; attempt += 1) {
  const query = new URLSearchParams({ query: `subject:"${subject}"` });
  const { messages } = await get(`/search?${query}`);
  match = messages?.find((message) => message.Subject === subject);
  if (match) break;
  await setTimeout(300);
}
assert.ok(match, 'Mailpit did not show the SMTP test message');
const stored = await get(`/message/${encodeURIComponent(match.ID)}`);
assert.equal(stored.MessageID, messageId.replace(/^<|>$/g, ''));
assert.equal(stored.Subject, subject);
assert.deepEqual(
  stored.To.map(({ Address }) => Address),
  [to],
);
assert.equal(stored.Text.trim(), text);
process.stdout.write(
  `Mailpit delivery: subject, recipient (${to}), body and SMTP Message-ID verified\n`,
);
