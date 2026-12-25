/**
 * Test preload: point the home folder at a temp dir before any module resolves
 * it, so tests can never read or write a real vault or ~/.cyboslite.
 */

import { afterAll, mock } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import * as os from "os";
import { join } from "path";

const home = mkdtempSync(join(os.tmpdir(), "personal-os-test-"));
process.env.HOME = process.env.USERPROFILE = home;
mock.module("os", () => ({ ...os, homedir: () => home }));

mkdirSync(join(home, ".cyboslite"));
writeFileSync(
  join(home, ".cyboslite", "config.json"),
  JSON.stringify({
    version: "1.0.0",
    vault: { path: join(home, "vault"), created: "2026-01-01" },
    setup_complete: true,
  })
);

const { getVaultPath } = await import("../connectors/_shared/vault");
if (!getVaultPath().startsWith(home)) throw new Error("Tests are not using the temp home folder");

afterAll(() => rmSync(home, { recursive: true, force: true }));
