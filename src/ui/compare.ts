import type { City } from "../city/types";
import type { Split, Stats } from "../net/protocol";

const LIGHTS = ["The timer", "Smart lights"];

/** What the two sides of a comparison are called, left and right. */
export function sideNames(split: Split, city: City | null): [string, string] {
  if (split.kind === "lights") return [LIGHTS[1 - split.value], LIGHTS[split.value]];
  return ["As it is", `${city?.roads[city.links[split.value].road].name ?? "Street"} closed`];
}

const EARLY = 300; // seconds; before that, only short trips have finished

/** The result so far, in one sentence about the change, or about the smart lights. */
export function verdict(split: Split, names: [string, string], [left, right]: [Stats, Stats | null]) {
  const before = left.trips - split.trips;
  const after = (right?.trips ?? split.trips) - split.trips;
  if (left.seconds - split.step / 10 < EARLY || before <= 0 || after <= 0) {
    return "Too early to tell. Give it five minutes of city time; 8× makes that quick.";
  }
  const swap = split.kind === "lights" && split.value === 0;
  const change = Math.round(100 * ((swap ? before / after : after / before) - 1));
  const more = change === 0 ? "as many trips finished" : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} trips finished`;
  return `${names[swap ? 0 : 1]}: ${more}${change === 0 ? " as" : " than"} ${split.kind === "lights" ? "with the timer" : "with it open"}.`;
}
