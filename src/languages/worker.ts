// Runs the language city away from the page, so that drawing stays smooth.
import blood from "./drivers/blood.wasm?url";
import go from "./drivers/go.wasm?url";
import { bloodBrain, goBrain, javaScriptBrain } from "./brains.ts";
import { MixedCity } from "./mixedCity.ts";
import { CARS_EACH, SHARE, WIDTH, type Settings, type Update } from "./settings.ts";

const WARM_UP = 2500; // ms
const BUSY = 5; // ms before every step of the test

const post = (update: Update, move: Transferable[] = []) => (self as unknown as Worker).postMessage(update, move);

const program = async (url: string) => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`could not load ${url}`);
  return answer.arrayBuffer();
};

async function start() {
  const [goProgram, bloodProgram] = await Promise.all([program(go), program(blood)]);
  const lanes = WIDTH * WIDTH * 4, cars = SHARE * 3;
  // The same order as LANGUAGES.
  const brains = [await goBrain(goProgram, cars, lanes), await bloodBrain(bloodProgram, cars, lanes), javaScriptBrain(cars, lanes)];
  const city = await MixedCity.create(bloodProgram, brains, SHARE, WIDTH);
  // Warm up: the browser starts every program in a slow form and improves it while it runs.
  for (const team of city.teams) city.add(team, 5000);
  for (const end = performance.now() + WARM_UP; performance.now() < end; ) {
    city.step("late", 1000);
    await new Promise((done) => setTimeout(done)); // lets the improved form take over
  }
  return city;
}

const city = start();
let timer = 0;

function run(city: MixedCity, { mode, budget, speed }: Settings) {
  clearTimeout(timer);
  if (speed === 0) return;
  const pause = 100 / speed; // ms between steps of a tenth of a second
  let next = performance.now();
  const loop = () => {
    // With few cars the processor would idle and slow down, just when the first language reaches its limit. So keep it busy during the test.
    if (mode === "test" && city.teams.some((team) => !team.full)) for (const end = performance.now() + BUSY; performance.now() < end; );
    city.step(mode, budget);
    const teams = city.teams.map((team) => ({
      cars: city.draw(team),
      count: team.count,
      ms: team.ms,
      decides: team.decided > 0 ? team.count / team.decided / 10 : 0,
      bumps: team.bumps,
      full: team.full,
    }));
    post({ teams }, teams.map((team) => team.cars.buffer));
    next = Math.max(next + pause, performance.now());
    timer = self.setTimeout(loop, next - performance.now());
  };
  loop();
}

let asked = 0;
let begun = false; // the first round follows the warm-up
self.onmessage = async ({ data }: MessageEvent<Settings & { restart: boolean }>) => {
  const mine = ++asked;
  try {
    const ready = await city;
    if (data.restart || !begun) {
      ready.clear();
      begun = true;
      if (data.mode === "late") for (const team of ready.teams) ready.add(team, CARS_EACH);
    }
    if (mine === asked) run(ready, data); // otherwise newer settings are on their way
  } catch (error) {
    post({ error: error instanceof Error ? error.message : String(error) });
  }
};
