#!/usr/bin/env bun
/**
 * UserPromptSubmit hook — logs every user message to vault sessions folder.
 * Claude Code sends a JSON payload on stdin; the text is in its `prompt` field.
 */

import { appendFileSync, mkdirSync, existsSync } from "fs";
import { isSetupComplete, resolveVaultPath, formatMMDD, formatYY, formatTime, formatISO } from "../connectors/_shared/vault";

let input = "";
try {
  const payload = JSON.parse(await Bun.stdin.text());
  input = String(payload.prompt ?? "").trim();
} catch {
  process.exit(0);
}

if (!input || !isSetupComplete()) process.exit(0);

const now = new Date();
const sessionsDir = resolveVaultPath("private", "context", "sessions");
mkdirSync(sessionsDir, { recursive: true });

const sessionFile = `${sessionsDir}/${formatMMDD(now)}-session-${formatYY(now)}.md`;

// Create file with header if it doesn't exist
if (!existsSync(sessionFile)) {
  appendFileSync(
    sessionFile,
    `---
date: ${formatISO(now)}
type: session-log
---

# Session Log — ${formatISO(now)}

`
  );
}

// Append the user prompt with timestamp
appendFileSync(sessionFile, `## ${formatTime(now)} | user\n${input}\n\n`);

// Output JSON for Claude Code hook runner:
// - systemMessage → displayed to the user in the console
const hookOutput = {
  systemMessage: `[session] logged to ${formatMMDD(now)}-session-${formatYY(now)}.md`,
};
console.log(JSON.stringify(hookOutput));
