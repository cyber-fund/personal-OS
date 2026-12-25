/**
 * Helpers that keep the local OAuth / setup servers private to this machine.
 * The wizard has no login and writes to the Keychain, so it must not be
 * reachable from the network or from other websites open in the browser.
 */

export const PORT = 3847;
export const LOOPBACK = "127.0.0.1";

const LOCAL_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

/**
 * True for requests made by our own pages (or a local tool such as curl).
 * - Host check: stops DNS rebinding, where another domain resolves to 127.0.0.1.
 * - Origin check: browsers attach Origin to every cross-site POST.
 */
export function isLocalRequest(headers: Headers): boolean {
  if (!LOCAL_HOSTS.has(headers.get("host") ?? "")) return false;
  const origin = headers.get("origin");
  return origin === null || LOCAL_HOSTS.has(origin.replace(/^http:\/\//, ""));
}

export function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
