import type { City } from "../city/types";
import type { Split } from "../net/protocol";

/** What sets the second future apart, in a few words. */
export function changeName(split: Split, city: City | null) {
  if (split.kind === "navigation") return split.value ? "Everyone avoids jams" : "Nobody avoids jams";
  if (split.kind === "lights") return split.value ? "Learned lights" : "Timer lights";
  return `${city?.roads[city.links[split.value].road].name ?? "Street"} closed`;
}
