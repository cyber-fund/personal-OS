import { expect, test } from "bun:test";
import { homedir } from "os";
import { expandHome } from "../connectors/_shared/vault";

test("only a leading ~ is expanded", () => {
  expect(expandHome("~/vault")).toBe(`${homedir()}/vault`);
  expect(expandHome("~")).toBe(homedir());
  const iCloud = "/Users/me/Library/Mobile Documents/com~apple~CloudDocs/vault";
  expect(expandHome(iCloud)).toBe(iCloud);
});
