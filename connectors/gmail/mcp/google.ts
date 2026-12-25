/**
 * Google Workspace pure helpers — scopes, response parsers, and request builders.
 *
 * Kept free of I/O and of the MCP server bootstrap so they can be unit-tested
 * directly (server.ts self-starts a transport on import).
 */

/**
 * OAuth scopes the Google connector requests. The refresh token must be minted
 * with these scopes — if you add a scope here, the user must re-run the OAuth
 * flow (the existing token will not have the new permission).
 *
 * `calendar.events` grants read + write on events (covers listing too).
 */
export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/documents.readonly",
  "https://www.googleapis.com/auth/spreadsheets.readonly",
  "https://www.googleapis.com/auth/presentations.readonly",
  // Docs/Sheets/Slides are read by explicit file ID (from the share URL), so no
  // Drive scope is needed — the per-app read-only scopes above are sufficient.
] as const;

// --- Gmail: reading ---

export interface GmailPart {
  mimeType?: string;
  filename?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
}

/** First non-attachment part of the given type, at any nesting depth. */
function findPart(part: GmailPart, mimeType: string): GmailPart | undefined {
  if (part.mimeType === mimeType && part.body?.data && !part.filename) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

/** Message body as plain text: prefers text/plain, falls back to stripped HTML. */
export function extractBody(payload: GmailPart | undefined): string | null {
  if (!payload) return null;
  const decode = (p: GmailPart) => Buffer.from(p.body!.data!, "base64url").toString("utf-8");

  const text = findPart(payload, "text/plain");
  if (text) return decode(text);
  const html = findPart(payload, "text/html");
  return html ? stripHtml(decode(html)) : null;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&") // last, so "&amp;lt;" becomes "&lt;" and not "<"
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// --- Gmail: drafting ---

/** RFC 2047-encode a header value if it isn't plain ASCII. Also removes line breaks. */
export function encodeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;

  // An encoded word may be at most 75 characters, so split on whole characters.
  const chunks: string[] = [""];
  for (const char of clean) {
    if (Buffer.byteLength(chunks[chunks.length - 1] + char) > 45) chunks.push("");
    chunks[chunks.length - 1] += char;
  }
  return chunks.map((c) => `=?UTF-8?B?${Buffer.from(c).toString("base64")}?=`).join("\r\n ");
}

/** Encode the display names in an address list, leaving the addresses alone. */
export function encodeAddresses(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/"?([^"<>,]*[^\x00-\x7f][^"<>,]*)"?\s*</g, (_, name) => `${encodeHeader(name)} <`)
    .trim();
}

export interface DraftMessage {
  to: string;
  subject: string;
  body: string;
  /** Message-ID of the email being answered, and that email's own References. */
  inReplyTo?: string;
  references?: string;
}

/** Build the RFC 2822 message for `drafts.create`. */
export function buildRawMessage(msg: DraftMessage): string {
  const headers = [
    `To: ${encodeAddresses(msg.to)}`,
    `Subject: ${encodeHeader(msg.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: text/plain; charset="UTF-8"`,
    "Content-Transfer-Encoding: 8bit",
  ];
  if (msg.inReplyTo) {
    headers.push(`In-Reply-To: ${msg.inReplyTo}`);
    headers.push(`References: ${[msg.references, msg.inReplyTo].filter(Boolean).join(" ")}`);
  }
  return [...headers, "", msg.body].join("\r\n");
}

// --- Google Docs ---

/** Flatten a Docs `documents.get` response to plain text. */
export function extractDocText(doc: any): string {
  const content = doc?.body?.content;
  if (!Array.isArray(content)) return "";
  const out: string[] = [];
  for (const el of content) {
    const elements = el?.paragraph?.elements;
    if (!Array.isArray(elements)) continue;
    let line = "";
    for (const e of elements) {
      const t = e?.textRun?.content;
      if (typeof t === "string") line += t;
    }
    out.push(line);
  }
  return out.join("").replace(/\n{3,}/g, "\n\n").trim();
}

// --- Google Sheets ---

/** Render a `spreadsheets.values.get` response as tab-separated rows. */
export function extractSheetText(valueRange: any): string {
  const values = valueRange?.values;
  if (!Array.isArray(values)) return "";
  return values
    .map((row: unknown[]) => (Array.isArray(row) ? row.map((c) => String(c ?? "")).join("\t") : ""))
    .join("\n")
    .trim();
}

// --- Google Slides ---

/** Concatenate all text from a `presentations.get` response, one block per slide. */
export function extractSlidesText(presentation: any): string {
  const slides = presentation?.slides;
  if (!Array.isArray(slides)) return "";
  const out: string[] = [];
  slides.forEach((slide: any, i: number) => {
    const parts: string[] = [];
    for (const pe of slide?.pageElements ?? []) {
      const textElements = pe?.shape?.text?.textElements;
      if (!Array.isArray(textElements)) continue;
      for (const te of textElements) {
        const t = te?.textRun?.content;
        if (typeof t === "string") parts.push(t);
      }
    }
    const text = parts.join("").trim();
    if (text) out.push(`## Slide ${i + 1}\n${text}`);
  });
  return out.join("\n\n").trim();
}

// --- Calendar event ---

export interface CalendarEventArgs {
  summary: string;
  start: string; // ISO datetime ("2026-07-01T15:00:00") or date ("2026-07-01")
  end: string;
  description?: string;
  location?: string;
  attendees?: string[]; // email addresses
  timeZone?: string;
}

function asTimePoint(value: string, timeZone?: string): Record<string, string> {
  // A bare YYYY-MM-DD is an all-day point; anything else is a dateTime.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: value };
  const point: Record<string, string> = { dateTime: value };
  if (timeZone) point.timeZone = timeZone;
  return point;
}

/** Build the Calendar `events.insert` request body. */
export function buildCalendarEventBody(args: CalendarEventArgs): Record<string, unknown> {
  const body: Record<string, unknown> = {
    summary: args.summary,
    start: asTimePoint(args.start, args.timeZone),
    end: asTimePoint(args.end, args.timeZone),
  };
  if (args.description) body.description = args.description;
  if (args.location) body.location = args.location;
  if (args.attendees && args.attendees.length > 0) {
    body.attendees = args.attendees.map((email) => ({ email }));
  }
  return body;
}
