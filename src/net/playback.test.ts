import assert from "node:assert/strict";
import { test } from "node:test";
import { Playback } from "./playback.ts";
import { decodeFrame, type Frame } from "./protocol.ts";

const frame = (step: number, x: number, heading = 0): Frame => ({
  future: 0,
  step,
  lights: new Uint8Array(1),
  poses: new Float32Array([x, 0, 0, heading]),
  flags: new Uint8Array(1),
});

test("cars glide forward without jumps when frames arrive unevenly", () => {
  const p = new Playback();
  let last = 0;
  let step = 0;
  for (let ms = 0; ms < 5000; ms += 16) {
    const jitter = step % 3 === 0 ? 30 : 0;
    if (ms >= step * 100 + jitter) p.push(frame(step, step++));
    p.advance(0.016, 1);
    const moved = (p.poses[0] ?? 0) - last;
    assert.ok(moved >= 0 && moved < 0.3, `moved ${moved} at ${ms} ms`);
    last += moved;
  }
  assert.ok(last > 45);
});

// A followed car stays still on screen only if its speed does.
test("a steady car moves at a steady speed", () => {
  const p = new Playback();
  const moves: number[] = [];
  let step = 0;
  let last = 0;
  for (let ms = 0; ms < 12000; ms += 16) {
    if (ms >= step * 100 + (step % 4) * 8) p.push(frame(step, step++));
    p.advance(0.016, 1);
    if (ms > 6000) moves.push(p.poses[0] - last);
    last = p.poses[0];
  }
  const mean = moves.reduce((a, b) => a + b) / moves.length;
  assert.ok(Math.max(...moves.map((m) => Math.abs(m - mean))) < mean * 0.05, `${Math.min(...moves)} to ${Math.max(...moves)}`);
});

test("headings take the short way around", () => {
  const p = new Playback();
  p.push(frame(0, 0, 6.2));
  p.push(frame(1, 0, 0.1));
  p.advance(0.05, 1);
  assert.ok(Math.cos(p.poses[3] - 6.29) > 0.99);
});

test("a restart starts over", () => {
  const p = new Playback();
  p.push(frame(500, 80));
  p.push(frame(501, 81));
  p.push(frame(1, 5));
  p.advance(0.016, 1);
  assert.equal(p.poses[0], 5);
});

test("decodes the binary layout", () => {
  const bytes = new DataView(new ArrayBuffer(9 + 1 + 13));
  bytes.setUint32(0, 9, true);
  bytes.setUint16(4, 1, true);
  bytes.setUint16(6, 1, true);
  bytes.setUint8(8, 1);
  bytes.setUint8(9, 6);
  bytes.setFloat32(10, -812.4, true);
  bytes.setFloat32(14, 600, true);
  bytes.setUint16(18, 8000, true);
  bytes.setUint16(20, 49152, true);
  bytes.setUint8(22, 2);
  const f = decodeFrame(bytes.buffer);
  assert.equal(f.future, 1);
  assert.equal(f.step, 9);
  assert.equal(f.lights[0], 6);
  assert.ok(Math.abs(f.poses[0] + 812.4) < 0.01);
  assert.equal(f.poses[1], 600);
  assert.equal(f.poses[2], 8);
  assert.ok(Math.abs(f.poses[3] - Math.PI * 1.5) < 0.001);
  assert.equal(f.flags[0], 2);
});
