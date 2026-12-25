#!/usr/bin/env bun
/**
 * personal-OS — SessionStart data collection orchestrator
 *
 * Collects from custom connectors (Telegram, Twitter, Gmail, Granola) in parallel.
 *
 * Called by SessionStart hook after setup.ts --check passes. Each connector's
 * `--collect` mode prints its result to stdout, or an error to stderr with a
 * non-zero exit code.
 */

import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const CONNECTORS_JSON = join(homedir(), ".cyboslite", "connectors.json");
const PROJECT_ROOT = join(import.meta.dir, "..");
const run = promisify(execFile);

interface Collector {
  timeoutMs: number;
  summarize: (stdout: string) => string;
}

/** Summary line built from the first number in stdout matching the pattern. */
const count = (pattern: RegExp, label: string) => (stdout: string) =>
  `${stdout.match(pattern)?.[1] ?? 0} ${label}`;

/** The connector's own "Name: ..." line, if it printed one. */
const statusLine = (stdout: string, prefix: string) =>
  stdout.split("\n").find((l) => l.startsWith(prefix))?.slice(prefix.length).trim();

const COLLECTORS: Record<string, Collector> = {
  telegram: { timeoutMs: 120_000, summarize: count(/(\d+) dialog/, "dialogs synced") },
  twitter: {
    timeoutMs: 60_000,
    summarize: (out) =>
      /\d+ posts?/.test(out)
        ? count(/(\d+) posts?/, "posts fetched")(out)
        : statusLine(out, "Twitter:") ?? "0 posts fetched",
  },
  gmail: { timeoutMs: 90_000, summarize: count(/(\d+) email/, "emails synced") },
  granola: {
    timeoutMs: 120_000,
    summarize: (out) =>
      statusLine(out, "Granola:") ?? count(/(\d+) calls? extracted/, "calls extracted")(out),
  },
};

interface CollectionResult {
  connector: string;
  success: boolean;
  message: string;
  durationMs: number;
}

function getEnabledConnectors(): string[] | null {
  if (!existsSync(CONNECTORS_JSON)) return null;
  try {
    const config = JSON.parse(readFileSync(CONNECTORS_JSON, "utf-8"));
    return Object.keys(COLLECTORS).filter((name) => config.custom_connectors?.[name]?.enabled);
  } catch {
    return null;
  }
}

/** One-line reason for a failure, skipping unrelated warnings printed before it. */
function describeFailure(connector: string, error: any, timeoutMs: number): string {
  if (error.killed) return `timed out after ${timeoutMs / 1000}s`;
  const stderr = String(error.stderr ?? "");
  const own = stderr.match(new RegExp(`^${connector}[\\s\\S]*`, "im"))?.[0];
  return (own ?? (stderr || error.message)).replace(/\s+/g, " ").trim().slice(0, 200);
}

async function collect(connector: string): Promise<CollectionResult> {
  const { timeoutMs, summarize } = COLLECTORS[connector];
  const server = join(PROJECT_ROOT, "connectors", connector, "mcp", "server.ts");
  const start = Date.now();
  let success = true;
  let message: string;
  try {
    const { stdout } = await run("bun", [server, "--collect"], {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    });
    message = summarize(stdout);
  } catch (e: any) {
    success = false;
    message = describeFailure(connector, e, timeoutMs);
  }
  return { connector, success, message, durationMs: Date.now() - start };
}

async function main() {
  const enabled = getEnabledConnectors();
  if (!enabled) {
    console.log("cybOS collection: no connectors.json found, skipping.");
    return;
  }
  if (enabled.length === 0) {
    console.log("cybOS collection: no custom connectors enabled.");
    return;
  }

  const results = await Promise.all(enabled.map(collect));

  const summary = [
    "cybOS data collection complete:",
    ...results.map(
      (r) => `  [${r.success ? "+" : "!"}] ${r.connector}: ${r.message} (${r.durationMs}ms)`
    ),
    "",
    "Reminder: run /cyber-twitter to create and schedule new posts.",
    "",
  ].join("\n");

  // Run by hand in a terminal: print the summary, not hook JSON
  if (process.stdout.isTTY) {
    console.log(summary);
    return;
  }

  // Output JSON for Claude Code hook runner:
  // - hookSpecificOutput.additionalContext → injected into Claude's context
  // - systemMessage → displayed to the user in the console
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: summary },
      systemMessage: summary,
    })
  );
}

main().catch((e) => {
  console.error("Collection failed:", e.message);
  process.exit(1);
});
