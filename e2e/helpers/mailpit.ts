export interface MailpitAddress {
  Name: string;
  Address: string;
}

export interface MailpitSummaryMessage {
  ID: string;
  MessageID: string;
  From: MailpitAddress;
  To: MailpitAddress[];
  Subject: string;
  Created: string;
  Snippet: string;
}

export interface MailpitMessage extends MailpitSummaryMessage {
  Text: string;
  HTML: string;
}

interface MailpitSearchResponse {
  total: number;
  messages: MailpitSummaryMessage[];
}

export interface WaitForEmailOptions {
  to: string;
  subjectIncludes?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  mailpitApiUrl?: string;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_POLL_INTERVAL_MS = 500;

function getMailpitBaseUrl(override?: string): string {
  const raw =
    override ??
    process.env.MAILPIT_API_URL ??
    `http://127.0.0.1:${process.env.MAILPIT_UI_PORT ?? '8025'}`;
  return raw.replace(/\/+$/, '');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Poll Mailpit HTTP API until a message addressed to `to` arrives or `timeoutMs` elapses.
 */
export async function waitForEmail(options: WaitForEmailOptions): Promise<MailpitMessage> {
  const {
    to,
    subjectIncludes,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    mailpitApiUrl,
  } = options;

  const baseUrl = getMailpitBaseUrl(mailpitApiUrl);
  const targetEmail = to.trim().toLowerCase();
  const deadline = Date.now() + timeoutMs;
  let lastError: string | undefined;
  let lastMatchCount = 0;

  while (Date.now() < deadline) {
    try {
      const searchUrl = `${baseUrl}/api/v1/search?query=${encodeURIComponent(`to:${targetEmail}`)}`;
      const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(5_000) });
      if (!searchRes.ok) {
        lastError = `Mailpit search returned HTTP ${searchRes.status} ${searchRes.statusText}`;
      } else {
        const data = (await searchRes.json()) as MailpitSearchResponse;
        const candidates = (data.messages ?? []).filter((msg) => {
          const recipientMatch = (msg.To ?? []).some(
            (addr) => addr.Address.trim().toLowerCase() === targetEmail,
          );
          if (!recipientMatch) return false;
          if (subjectIncludes) {
            return msg.Subject.toLowerCase().includes(subjectIncludes.toLowerCase());
          }
          return true;
        });

        lastMatchCount = candidates.length;
        if (candidates.length > 0) {
          const latest = candidates[0];
          const msgRes = await fetch(`${baseUrl}/api/v1/message/${encodeURIComponent(latest.ID)}`, {
            signal: AbortSignal.timeout(5_000),
          });
          if (msgRes.ok) {
            return (await msgRes.json()) as MailpitMessage;
          }
          lastError = `Mailpit message fetch returned HTTP ${msgRes.status} ${msgRes.statusText}`;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    await delay(pollIntervalMs);
  }

  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for email to "${targetEmail}" at ${baseUrl}` +
      (subjectIncludes ? ` (subject containing "${subjectIncludes}")` : '') +
      `. Matches seen: ${lastMatchCount}.` +
      (lastError ? ` Last error: ${lastError}` : ''),
  );
}

/**
 * Extract the `/verify-email?token=...` URL from a Mailpit message body.
 */
export function extractVerificationLink(message: MailpitMessage): string {
  const candidates = [message.Text ?? '', message.HTML ?? ''];
  const urlPattern = /https?:\/\/[^\s"'<>]+?\/verify-email\?[^\s"'<>]*token=[^\s"'<>]+/i;

  for (const body of candidates) {
    const match = body.match(urlPattern);
    if (match) {
      const cleaned = match[0].replaceAll('&amp;', '&');
      const parsed = new URL(cleaned);
      if (!parsed.searchParams.get('token')) {
        throw new Error(`Extracted verification URL is missing token parameter: ${cleaned}`);
      }
      return parsed.toString();
    }
  }

  throw new Error(
    `Could not find /verify-email?token=... link in email "${message.Subject}" (ID: ${message.ID}).`,
  );
}
