import type { City } from "../city/types";
import type { Split } from "../net/protocol";

/** What sets the second future apart, in a few words. */
export function changeName(split: Split, city: City | null) {
  if (split.kind === "avoidJams") return split.value ? "Drivers avoid jams" : "Drivers ignore jams";
  return `${city?.roads[city.links[split.value].road].name ?? "Street"} closed`;
}
