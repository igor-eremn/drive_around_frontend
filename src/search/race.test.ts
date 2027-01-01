import assert from "node:assert/strict";
import test from "node:test";
import type { Run } from "../net/protocol.ts";
import { lengthOf, lookedAt, result } from "./race.ts";

const run = (method: Run["method"], blocks: number, seconds: number): Run => ({ method, visits: Array(blocks * 2).fill(0), path: [0, 1, 2], seconds, micros: 40 });

test("the result names the fastest way, the least looking and the detours", () => {
  const runs = [run("astar", 80, 200), run("dijkstra", 300, 200), run("bfs", 290, 275), run("dfs", 90, 7721)];
  assert.equal(result(runs), "A* and Dijkstra found the fastest way. A* looked at the fewest blocks for it: 80. BFS's way takes 1 min 15 s longer. DFS's way takes 2 h 5 min longer.");
  assert.equal(result(runs.slice(2)), "BFS found the fastest way, after 290 blocks. DFS's way takes 2 h 4 min longer.");
  assert.equal(result(runs.slice(0, 1)), "");
  assert.equal(lengthOf(runs), 303);
  assert.equal(lookedAt(runs[0], 500), 80);
});
