import type { Future, Stats } from "../net/protocol";

/** What the chart remembers of one moment, by future. The second is null while there is only one. */
export type Moment = { seconds: number; standing: [number, number | null]; stood: [number, number | null]; trips: [number, number | null] };

const LONGEST = 1200; // moments

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Adds the newest numbers. The second future's belong to the moment the first just reported. */
export function remember(history: Moment[], future: Future, stats: Stats): Moment[] {
  const last = history.at(-1);
  const stood = sum(stats.stood);
  if (future === 1) {
    if (!last || last.seconds !== stats.seconds) return history;
    return [...history.slice(0, -1), { ...last, standing: [last.standing[0], stats.waiting], stood: [last.stood[0], stood], trips: [last.trips[0], stats.trips] }];
  }
  const now: Moment = { seconds: stats.seconds, standing: [stats.waiting, null], stood: [stood, null], trips: [stats.trips, null] };
  if (last && stats.seconds < last.seconds) return [now]; // a new city
  if (last && stats.seconds === last.seconds) return history; // paused
  return [...history, now].slice(-LONGEST);
}
