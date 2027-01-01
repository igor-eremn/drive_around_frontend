import assert from "node:assert/strict";
import { test } from "node:test";
import { Quality } from "./quality.ts";

test("a slow graphics card steps down and stays there after two retries", () => {
  const q = new Quality();
  assert.deepEqual([q.tooSlow(15), q.tooSlow(22)], [1, 0]);
  assert.equal(q.tooSlow(35), 0); // still slow, but plain graphics helped
  assert.deepEqual([q.retry(), q.tooSlow(22), q.retry(), q.tooSlow(22)], [1, 0, 1, 0]);
  assert.equal(q.mayRetry, false);
  assert.equal(q.retry(), 0);
});

test("a browser that caps every page at 30 keeps everything", () => {
  const q = new Quality();
  assert.deepEqual([q.tooSlow(30), q.tooSlow(30), q.tooSlow(31), q.tooSlow(30)], [1, 0, 2, 2]);
  assert.equal(q.mayRetry, false);
});

test("everything comes back after a busy moment", () => {
  const q = new Quality();
  q.tooSlow(20);
  q.tooSlow(30);
  assert.deepEqual([q.retry(), q.retry()], [1, 2]);
});
