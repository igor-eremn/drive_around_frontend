// Runs the language city away from the page, so that drawing stays smooth.
import blood from "./drivers/blood.wasm?url";
import go from "./drivers/go.wasm?url";
import { bloodBrain, goBrain, javaScriptBrain } from "./brains.ts";
import { MixedCity } from "./mixedCity.ts";
import { CARS_EACH, SHARE, WIDTH, type Settings, type Update } from "./settings.ts";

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
  return MixedCity.create(bloodProgram, brains, SHARE, WIDTH);
}

const city = start();
let timer = 0;

function run(city: MixedCity, { mode, budget, speed }: Settings) {
  clearTimeout(timer);
  if (speed === 0) return;
  const pause = 100 / speed; // ms between steps of a tenth of a second
  let next = performance.now();
  const loop = () => {
    city.step(mode, budget);
    const teams = city.teams.map((team) => ({
      cars: city.draw(team),
      count: team.count,
      ms: team.ms,
      decides: team.decided > 0 ? team.count / team.decided / 10 : 0,
      bumps: team.bumps,
    }));
    post({ teams }, teams.map((team) => team.cars.buffer));
    next = Math.max(next + pause, performance.now());
    timer = self.setTimeout(loop, next - performance.now());
  };
  loop();
}

let asked = 0;
self.onmessage = async ({ data }: MessageEvent<Settings & { restart: boolean }>) => {
  const mine = ++asked;
  try {
    const ready = await city;
    if (data.restart) {
      ready.clear();
      if (data.mode === "cars") for (const team of ready.teams) ready.add(team, CARS_EACH);
    }
    if (mine === asked) run(ready, data); // otherwise newer settings are on their way
  } catch (error) {
    post({ error: error instanceof Error ? error.message : String(error) });
  }
};
