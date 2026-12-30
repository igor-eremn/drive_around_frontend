import assert from "node:assert/strict";
import { test } from "node:test";
import type { Split, Stats } from "../net/protocol.ts";
import type { City } from "../city/types.ts";
import { gains, sideNames, verdict } from "./compare.ts";

const at = (seconds: number, trips: number) => ({ seconds, trips }) as Stats;
const split = (kind: Split["kind"], value: number): Split => ({ kind, value, step: 1000, trips: 50, waited: 0 });
const say = (s: Split, left: number, right: number, seconds = 1000) => verdict(s, sideNames(s, null), [at(seconds, left), at(seconds, right)]);

test("the verdict is about the smart lights, whichever side they are on", () => {
  assert.equal(say(split("lights", 1), 150, 174), "Smart lights: 24% more trips finished than with the timer.");
  assert.equal(say(split("lights", 0), 174, 150), "Smart lights: 24% more trips finished than with the timer.");
  assert.deepEqual(sideNames(split("lights", 0), null), ["Smart lights", "The timer"]);
});

test("a closed street is compared with the open one", () => {
  assert.equal(say(split("close", 3), 150, 140), "Street closed: 10% fewer trips finished than with it open.");
  assert.equal(say(split("close", 3), 150, 150), "Street closed: as many trips finished as with it open.");
});

test("training is compared with the network before it", () => {
  assert.equal(say(split("training", 1), 150, 250), "After training: 100% more trips finished than before.");
});

test("no verdict before five minutes, or without trips", () => {
  assert.match(say(split("lights", 1), 150, 174, 399), /^Too early/);
  assert.match(say(split("lights", 1), 50, 50), /^Too early/);
});

test("streets are judged by the cars standing since the split, best first", () => {
  const city = { roads: [{ name: "Main" }, { name: "Side" }, { name: "Shut" }], links: [{ road: 0 }, { road: 0 }, { road: 1 }, { road: 2 }] } as City;
  // The split was at 100 s, so 400 s have passed.
  const timer = { seconds: 500, flow: [50, 50, 50, 50], stood: [9000, 5000, 1000, 4000] } as Stats;
  const smart = { seconds: 500, flow: [50, 50, 50, -1], stood: [5000, 5000, 1800, 0] } as Stats;
  const main = { street: "Main", cars: -10, clear: true };
  assert.deepEqual(gains(split("lights", 1), city, [timer, smart]), [main, { street: "Side", cars: 2, clear: false }]);
  assert.deepEqual(gains(split("lights", 0), city, [smart, timer])[0], main);
});
