import { expect, test } from "bun:test";
import {
  buildRawMessage,
  encodeAddresses,
  encodeHeader,
  extractBody,
  stripHtml,
} from "../connectors/gmail/mcp/google";

const part = (mimeType: string, text: string) => ({
  mimeType,
  body: { data: Buffer.from(text).toString("base64url") },
});

const decodeWords = (s: string) =>
  s
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b64) => Buffer.from(b64, "base64").toString());

test("extractBody strips HTML-only messages, including styles", () => {
  const html = "<html><head><style>p{color:red}</style></head><body><p>Hi &amp; bye</p></body></html>";
  expect(extractBody(part("text/html", html))).toBe("Hi & bye");
});

test("extractBody finds text at any depth and skips text attachments", () => {
  const payload = {
    mimeType: "multipart/mixed",
    parts: [
      { ...part("text/plain", "attached log"), filename: "log.txt" },
      {
        mimeType: "multipart/related",
        parts: [{ mimeType: "multipart/alternative", parts: [part("text/plain", "the message")] }],
      },
    ],
  };
  expect(extractBody(payload)).toBe("the message");
  expect(extractBody(part("application/pdf", "%PDF"))).toBeNull();
});

test("stripHtml decodes entities once", () => {
  expect(stripHtml("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
});

test("non-ASCII headers are RFC 2047 encoded and survive a round trip", () => {
  const subject = "Встреча в четверг: обсудим бюджет и планы на следующий квартал 🚀";
  const encoded = encodeHeader(subject);
  expect(encoded).toMatch(/^[\x20-\x7e\r\n]+$/);
  expect(encoded.split("\r\n ").every((word) => word.length <= 75)).toBe(true);
  expect(decodeWords(encoded)).toBe(subject);
  expect(encodeHeader("Plain subject")).toBe("Plain subject");
});

test("encodeAddresses only touches non-ASCII display names", () => {
  const out = encodeAddresses('Иван <ivan@example.com>, "Doe, Jane" <jane@example.com>');
  expect(decodeWords(out)).toBe('Иван <ivan@example.com>, "Doe, Jane" <jane@example.com>');
  expect(out).toContain("<ivan@example.com>");
});

test("buildRawMessage threads replies and cannot be given extra headers", () => {
  const raw = buildRawMessage({
    to: "a@example.com\r\nBcc: evil@example.com",
    subject: "Re: Hi\nX-Injected: 1",
    body: "Hello",
    inReplyTo: "<2@mail>",
    references: "<1@mail>",
  });
  const headers = raw.split("\r\n\r\n")[0].split("\r\n");
  expect(headers.some((h) => /^(Bcc|X-Injected):/i.test(h))).toBe(false);
  expect(headers).toContain("In-Reply-To: <2@mail>");
  expect(headers).toContain("References: <1@mail> <2@mail>");
});
