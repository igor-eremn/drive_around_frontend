import type { Junction } from "../net/protocol";

const place = (street: string) => street || "the other street";

/** What a light does now, and why, in words. */
export function lightStory({ phase, green, crowds, decision }: Junction): { does: string; because: string } {
  const [here, there] = [place(crowds[phase].street), place(crowds[1 - phase].street)];
  const { why, left, costs } = decision;
  const change = decision.switch;
  const chosen = change ? there : here;
  const [low, high] = [Math.min(...costs), Math.max(...costs)];
  const less = Math.round(100 * (1 - low / high));
  const because = {
    new: "Every green lasts at least 5 seconds.",
    siren: change ? `An ambulance or police car is coming on ${there}.` : `An ambulance or police car is coming, so ${here} keeps its green.`,
    limit: `${here} has had green for a minute and someone waits on ${there}, so it must change.`,
    clock: change ? "The timer says it is time, whatever the traffic." : `The timer changes it in ${Math.max(1, Math.round(left))} s, whatever the traffic.`,
    near: `Only ${chosen} has cars near that want to cross.`,
    soon: `Nobody is near, and the next car comes on ${chosen}.`,
    network: `The network expects ${less >= 1 ? `${less}% less` : "slightly less"} waiting if it ${change ? "changes" : "stays"}.`,
    "": "",
  }[why];
  return { does: change || !green ? `Changing to ${there}` : `Stays green for ${here}`, because };
}
