import assert from "node:assert/strict";
import { test } from "node:test";
import type { Stats } from "../net/protocol.ts";
import { remember, type Moment } from "./history.ts";

const stats = (seconds: number, waiting: number) => ({ seconds, waiting, trips: waiting, stood: [waiting, 1] }) as Stats;

test("both futures share a moment, and a new city starts over", () => {
  let h: Moment[] = remember([], 0, stats(1, 5));
  h = remember(h, 0, stats(2, 6));
  h = remember(h, 1, stats(2, 4));
  h = remember(h, 1, stats(9, 99)); // from another moment
  assert.deepEqual(h.map((m) => m.standing), [[5, null], [6, 4]]);
  assert.deepEqual(h[1].stood, [7, 5]);
  assert.equal(remember(h, 0, stats(2, 6)), h); // paused
  assert.equal(remember(h, 0, stats(0, 1)).length, 1);
});
