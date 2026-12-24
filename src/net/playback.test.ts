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

test("headings take the short way around", () => {
  const p = new Playback();
  p.push(frame(0, 0, 6.2));
  p.push(frame(1, 0, 0.1));
  p.advance(0.05, 1);
  assert.ok(p.poses[3] >= 6.2 && p.poses[3] <= 6.4);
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
  const bytes = new DataView(new ArrayBuffer(9 + 1 + 8));
  bytes.setUint32(0, 9, true);
  bytes.setUint16(4, 1, true);
  bytes.setUint16(6, 1, true);
  bytes.setUint8(8, 1);
  bytes.setUint8(9, 6);
  bytes.setInt16(10, -20310, true);
  bytes.setInt16(12, 15000, true);
  bytes.setUint8(14, 160);
  bytes.setUint16(15, 49152, true);
  bytes.setUint8(17, 2);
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
