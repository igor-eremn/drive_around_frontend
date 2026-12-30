import assert from "node:assert/strict";
import { test } from "node:test";
import type { Junction } from "../net/protocol.ts";
import { lightStory } from "./lightStory.ts";

const crowd = (street: string) => ({ street, near: 0, standing: 0, longest: 0, ahead: 0 });
const junction = (change: Partial<Junction>, decision: Partial<Junction["decision"]>): Junction => ({
  id: 1,
  phase: 1,
  green: true,
  since: 8,
  crowds: [crowd("Elm Street"), crowd("Oak Avenue")],
  ...change,
  decision: { switch: false, why: "network", costs: [2, 3], left: 0, ...decision },
});

test("a light names the street it chose", () => {
  assert.equal(lightStory(junction({}, {})).does, "Stays green for Oak Avenue");
  assert.equal(lightStory(junction({}, { switch: true })).does, "Changing to Elm Street");
  assert.equal(lightStory(junction({}, { costs: [320, 329] })).because, "The network expects 3% less waiting if it stays.");
  assert.equal(lightStory(junction({}, { costs: [0, 0] })).because, "The network expects slightly less waiting if it stays.");
  assert.equal(lightStory(junction({}, { why: "near" })).because, "Only Oak Avenue has cars near that want to cross.");
  assert.equal(lightStory(junction({ green: false }, { why: "near", switch: true })).because, "Only Elm Street has cars near that want to cross.");
  assert.match(lightStory(junction({ phase: 0 }, { why: "limit", switch: true })).because, /^Elm Street has had green .* waits on Oak Avenue/);
});
