import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { formatISO, formatMMDD, resolveVaultPath } from "../connectors/_shared/vault";

test("the prompt log stores the prompt, not the hook payload", async () => {
  const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../scripts/log-prompt.ts")], {
    stdin: new Blob([
      JSON.stringify({
        session_id: "abc123",
        transcript_path: "/tmp/transcript.jsonl",
        hook_event_name: "UserPromptSubmit",
        prompt: "What is on my calendar?",
      }),
    ]),
    env: { ...process.env },
  });
  expect(await proc.exited).toBe(0);

  const dir = resolveVaultPath("private", "context", "sessions");
  const log = readFileSync(join(dir, readdirSync(dir)[0]), "utf-8");
  expect(log).toContain("| user\nWhat is on my calendar?\n");
  expect(log).not.toContain("transcript_path");
});

test("formatISO and formatMMDD agree on the local date", () => {
  for (const hour of [0, 12, 23]) {
    const date = new Date(2026, 0, 5, hour, 30);
    expect(formatISO(date)).toBe("2026-01-05");
    expect(formatMMDD(date)).toBe("0105");
  }
});
