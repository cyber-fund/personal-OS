import { expect, test } from "bun:test";
import { readFileSync } from "fs";
import { getLastSavedMessageId, saveConversation } from "../connectors/telegram/core/conversation";
import {
  findTrackedDialog,
  rankMatches,
  type DialogInfo,
  type MessageInfo,
} from "../connectors/telegram/core/dialogs";

const dialog = (id: string, title: string, extra: Partial<DialogInfo> = {}): DialogInfo => ({
  id,
  title,
  type: "private",
  unreadCount: 0,
  lastMessageDate: new Date(),
  entity: {} as any,
  ...extra,
});

const message = (id: number, text: string): MessageInfo => ({
  id,
  date: new Date("2026-01-02T10:00:00Z"),
  sender: "Someone",
  text,
  isOutgoing: false,
});

test("a tracked chat never matches a different chat with a similar name", () => {
  const joanna = dialog("1", "Joanna", { username: "joanna" });
  const ann = dialog("2", "Ann", { username: "ann" });
  const tracked = { peerId: null, username: "ann", title: "Ann", type: "private" };

  expect(findTrackedDialog([joanna, ann], tracked)).toBe(ann);
  expect(findTrackedDialog([joanna], tracked)).toBeNull();
});

test("a tracked chat is found by peer ID after a rename, in marked or bare form", () => {
  const group = dialog("-1001234", "New name", { type: "group" });
  const sameIdUser = dialog("1234", "Some user");
  const tracked = { peerId: "1234", username: null, title: "Old name", type: "group" };
  expect(findTrackedDialog([sameIdUser, group], tracked)).toBe(group);
});

test("exact matches rank above more recent partial ones", () => {
  const joanna = dialog("1", "Joanna");
  const ann = dialog("2", "Ann");
  expect(rankMatches([joanna, ann], "ann")).toEqual([ann, joanna]);
  expect(rankMatches([joanna, ann], "@ann")[0]).toBe(joanna); // no such username: order unchanged
});

test("chats with the same or a non-Latin name get their own files", () => {
  const chats = [
    dialog("11", "Alex"),
    dialog("12", "Alex"),
    dialog("13", "张伟"),
    dialog("14", "🔥"),
  ];
  const saved = chats.map((c, i) => saveConversation(c, [message(100 - i, `from ${c.id}`)]));

  expect(saved.map((s) => s.slug)).toEqual(["alex", "alex-12", "chat-13", "chat-14"]);
  expect(saved.every((s) => s.newMessages === 1)).toBe(true);
  expect(readFileSync(saved[0].filePath, "utf-8")).not.toContain("from 12");

  // Later syncs keep going to the same files
  expect(getLastSavedMessageId(chats[1])).toBe(99);
  expect(saveConversation(chats[1], [message(101, "again")]).slug).toBe("alex-12");
});
