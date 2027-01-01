import type { Run } from "../net/protocol";

export const METHODS: Record<Run["method"], { name: string; idea: string }> = {
  astar: { name: "A*", idea: "Heads for the destination. The cars use this one." },
  dijkstra: { name: "Dijkstra", idea: "Spreads to whatever is quickest to reach." },
  bfs: { name: "BFS", idea: "Spreads block by block, however long a block takes." },
  dfs: { name: "DFS", idea: "Follows one way to its end, then turns back." },
};

/** Blocks a method looked at after that many steps. */
export const lookedAt = (run: Run, step: number) => Math.min(Math.floor(step), run.visits.length / 2);

/** Steps until the whole replay is over, with every route drawn. */
export const lengthOf = (runs: Run[]) => Math.max(...runs.map((r) => r.visits.length / 2 + r.path.length));

export const minutes = (seconds: number) => {
  const all = Math.round(seconds);
  if (all < 60) return `${all} s`;
  return all < 3600 ? `${Math.floor(all / 60)} min ${all % 60} s` : `${Math.floor(all / 3600)} h ${Math.floor((all % 3600) / 60)} min`;
};

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Who found the fastest way, who needed the least looking, and who drives a detour. */
export function result(runs: Run[]) {
  if (runs.length < 2) return "";
  const best = Math.min(...runs.map((r) => r.seconds));
  const quick = runs.filter((r) => r.seconds === best).sort((a, b) => a.visits.length - b.visits.length);
  const names = quick.map((r) => METHODS[r.method].name);
  const first = quick.length > 1
    ? `${list(names)} found the fastest way. ${names[0]} looked at the fewest blocks for it: ${quick[0].visits.length / 2}.`
    : `${names[0]} found the fastest way, after ${quick[0].visits.length / 2} blocks.`;
  const slow = runs.filter((r) => r.seconds > best).map((r) => `${METHODS[r.method].name}'s way takes ${minutes(r.seconds - best)} longer.`);
  return [first, ...slow].join(" ");
}
