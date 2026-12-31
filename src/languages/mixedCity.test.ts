import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { bloodBrain, goBrain, javaScriptBrain } from "./brains.ts";
import { DRAWN, MixedCity } from "./mixedCity.ts";

const read = (name: string) => fs.readFileSync(new URL(`./drivers/${name}.wasm`, import.meta.url));
const WIDTH = 20, SHARE = 6000;

async function start() {
  const lanes = WIDTH * WIDTH * 4, cars = SHARE * 3;
  const brains = [await goBrain(read("go"), cars, lanes), await bloodBrain(read("blood"), cars, lanes), javaScriptBrain(cars, lanes)];
  return MixedCity.create(read("blood"), brains, SHARE, WIDTH);
}

test("all languages decide exactly the same", async () => {
  const city = await start();
  for (const team of city.teams) city.add(team, 1500);
  const { from, count } = city.teams[0];
  for (let step = 0; step < 1000; step++) {
    city.step("late", 1000);
    if (step % 50) continue;
    const [go, blood, js] = city.teams.map(({ brain }) => {
      brain.think(from, count, city.time);
      return Buffer.from(new Uint8Array(brain.memory.buffer, brain.acc + from * 8, count * 8));
    });
    assert(go.equals(blood), `Blood differs at step ${step}`);
    assert(go.equals(js), `JavaScript differs at step ${step}`);
  }
  assert.deepEqual(city.teams.map((team) => team.bumps), [0, 0, 0], "nobody bumps while everyone decides in time");
  const drawn = city.draw(city.teams[2]);
  assert.equal(drawn.length, city.teams[2].count * DRAWN);
  assert(drawn.every((x) => x > -130 && x < WIDTH * 120 + 130), "a car left the city");
});

test("who decides too late bumps into others", async () => {
  const city = await start();
  for (const team of city.teams) city.add(team, 1500);
  const slow = city.teams[0];
  const think = slow.brain.think;
  // Every car takes it 0.1 ms: with 2 ms it decides for 20 cars at a time.
  slow.brain.think = (from, count, step) => {
    think(from, count, step);
    slow.perCar = 0.1;
    for (const end = performance.now() + count * 0.1; performance.now() < end; );
  };
  for (let step = 0; step < 600; step++) city.step("late", 2);
  assert(slow.decided < 100);
  assert(slow.bumps > 50, `only ${slow.bumps} bumps`);
});

test("in the test everyone gets equally many cars until it is full", async () => {
  const city = await start();
  const slow = city.teams[0];
  const think = slow.brain.think;
  // Go needs half a millisecond per 100 cars here, so it must stop first.
  slow.brain.think = (from, count, step) => {
    think(from, count, step);
    for (const end = performance.now() + count * 0.005; performance.now() < end; );
  };
  for (let step = 0; step < 150; step++) city.step("test", 2);
  assert(slow.full);
  const [go, blood, js] = city.teams.map((team) => team.count);
  assert(go > 200 && go < blood * 0.6, `Go stopped at ${go}, Blood has ${blood}`);
  assert(Math.abs(blood - js) < 100 || city.teams[1].full || city.teams[2].full, "those still running have equally many");
  const before = slow.count;
  for (let step = 0; step < 20; step++) city.step("test", 2);
  assert.equal(slow.count, before, "a full language gets no more cars");
});
