import { expect, test } from "bun:test";
import { mergeConnectorsConfig } from "../scripts/server/connectors-config";
import server from "../scripts/server/index";

const request = (path: string, headers: Record<string, string>, body?: unknown) =>
  server.fetch(
    new Request(`http://localhost:3847${path}`, {
      method: body ? "POST" : "GET",
      headers: { host: "localhost:3847", ...headers },
      body: body ? JSON.stringify(body) : undefined,
    })
  );

test("the setup server only listens on this machine", () => {
  expect(server.hostname).toBe("127.0.0.1");
});

test("requests from other sites are refused", async () => {
  const evil = await request("/api/connectors", { origin: "https://evil.example", "content-type": "text/plain" }, {});
  const rebound = await request("/api/status", { host: "evil.example:3847" });
  const own = await request("/api/status", { origin: "http://localhost:3847" });
  expect([evil.status, rebound.status, own.status]).toEqual([403, 403, 200]);
});

test("the OAuth callback escapes the error it displays", async () => {
  const res = await request("/api/gmail/callback?error=%3Cscript%3Ealert(1)%3C/script%3E", {});
  expect(res.status).toBe(200);
  expect(await res.text()).not.toContain("<script>alert(1)");
});

test("re-running setup keeps connectors that were left blank", () => {
  const saved = {
    custom_connectors: { telegram: { enabled: true }, granola: { enabled: true, mode: "scrape" } },
  };
  const form = {
    custom_connectors: {
      telegram: { enabled: false },
      granola: { enabled: false },
      slack: { enabled: true },
      asana: { enabled: false },
    },
  };
  expect(mergeConnectorsConfig(saved, form).custom_connectors).toEqual({
    telegram: { enabled: true },
    granola: { enabled: true, mode: "scrape" },
    slack: { enabled: true },
    asana: { enabled: false },
  });
});
