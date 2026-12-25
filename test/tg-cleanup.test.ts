import { expect, test } from "bun:test";
import { Api } from "telegram";
import { returnBigInt } from "telegram/Helpers";
import { isDeletable } from "../scripts/tg-cleanup/execute";
import { runDryRun } from "../scripts/tg-cleanup/plan";

const CUTOFF = 1_700_000_000;

function user(id: number, firstName: string) {
  return {
    id: returnBigInt(id),
    entity: new Api.User({ id: returnBigInt(id), firstName }),
    inputEntity: new Api.InputPeerUser({ userId: returnBigInt(id), accessHash: returnBigInt(0) }),
  };
}

const client: any = {
  getDialogs: async () => [user(1, "Alice"), user(2, "Boss"), user(3, "Carol")],
  getMe: async () => new Api.User({ id: returnBigInt(99) }),
  async *iterMessages() {
    yield { id: 10, date: CUTOFF - 100 };
  },
};

test("a resumed dry run drops chats excluded since the interruption", async () => {
  let counted = 0;
  const options = { olderThan: "30d", cutoffEpoch: CUTOFF, fresh: false };

  const first = await runDryRun(client, {
    ...options,
    filters: {},
    shouldStop: () => counted++ >= 2, // interrupted after Alice and Boss
  });
  expect(first.stopped).toBe(true);

  const second = await runDryRun(client, {
    ...options,
    filters: { exclude: ["Boss"] },
    shouldStop: () => false,
  });
  expect(second.resumed).toBe(true);
  expect(second.plan!.chats.map((c) => c.title)).toEqual(["Alice", "Carol"]);
});

test("isDeletable re-checks age and ownership", () => {
  const old = CUTOFF - 1;
  expect(isDeletable({ date: old }, "all", CUTOFF)).toBe(true);
  expect(isDeletable({ date: CUTOFF }, "all", CUTOFF)).toBe(false);
  expect(isDeletable({ date: old, out: true }, "mine", CUTOFF)).toBe(true);
  expect(isDeletable({ date: old, out: false }, "mine", CUTOFF)).toBe(false);
  expect(isDeletable({ date: old, out: true }, "skip", CUTOFF)).toBe(false);
});
