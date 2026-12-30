import type { City } from "../city/types";
import type { Split, Stats } from "../net/protocol";

const LIGHTS = ["The timer", "Smart lights"];

/** What the two sides of a comparison are called, left and right. */
export function sideNames(split: Split, city: City | null): [string, string] {
  if (split.kind === "lights") return [LIGHTS[1 - split.value], LIGHTS[split.value]];
  if (split.kind === "training") return ["Before training", "After training"];
  return ["As it is", `${city?.roads[city.links[split.value].road].name ?? "Street"} closed`];
}

const EARLY = 300; // seconds; before that, only short trips have finished

export const tooEarly = (split: Split, now: Stats) => now.seconds - split.step / 10 < EARLY;

/** The result so far, in one sentence about the change, or about the smart lights. */
export function verdict(split: Split, names: [string, string], [left, right]: [Stats, Stats | null]) {
  const before = left.trips - split.trips;
  const after = (right?.trips ?? split.trips) - split.trips;
  if (tooEarly(split, left) || before <= 0 || after <= 0) {
    return "Too early to tell. Give it five minutes of city time; 8× makes that quick.";
  }
  const swap = split.kind === "lights" && split.value === 0;
  const change = Math.round(100 * ((swap ? before / after : after / before) - 1));
  const more = change === 0 ? "as many trips finished" : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} trips finished`;
  return `${names[swap ? 0 : 1]}: ${more}${change === 0 ? " as" : " than"} ${{ lights: "with the timer", training: "before", close: "with it open" }[split.kind]}.`;
}

/** How many cars more, or if negative fewer, stand on a street on average since the split. */
export type Gain = { street: string; cars: number; clear: boolean };

/**
 * What the change, or the smart lights, did to every street that stayed open, best first.
 * Both futures share their past, so the difference in standing time is all from after the split.
 */
export function gains(split: Split, city: City, [left, right]: [Stats, Stats]): Gain[] {
  const seconds = left.seconds - split.step / 10;
  const swap = split.kind === "lights" && split.value === 0;
  const [without, by] = swap ? [right, left] : [left, right];
  const streets = new Map<string, { cars: number; share: number }>();
  city.links.forEach((link, i) => {
    if (left.flow[i] < 0 || right.flow[i] < 0) return; // closed: of course nobody stands there
    const name = city.roads[link.road].name;
    const sum = streets.get(name) ?? { cars: 0, share: 0 };
    sum.cars += (by.stood[i] - without.stood[i]) / seconds;
    sum.share += without.stood[i] / without.seconds;
    streets.set(name, sum);
  });
  return [...streets]
    // In ten measured cities, smaller differences than these were mostly chance.
    .map(([street, { cars, share }]) => ({ street, cars, clear: Math.abs(cars) >= 3 && Math.abs(cars) >= share / 10 }))
    .sort((a, b) => a.cars - b.cars);
}

/** Which side has the change, or the smart lights: 0 left, 1 right. */
export const better = (split: Split) => (split.kind === "lights" && split.value === 0 ? 0 : 1);

/** Drivers who have finished more trips with the change, or the smart lights, and those with fewer. */
export function further(split: Split, [left, right]: [Stats, Stats]) {
  const [by, without] = better(split) ? [right, left] : [left, right];
  let [ahead, behind] = [0, 0];
  by.finished.forEach((n, car) => {
    if (n > without.finished[car]) ahead++;
    else if (n < without.finished[car]) behind++;
  });
  return { ahead, behind };
}
