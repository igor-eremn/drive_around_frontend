import type { Frame, Future } from "./protocol.ts";

const STEPS_PER_SECOND = 10;

/**
 * Plays received frames back smoothly. It runs slightly behind the newest
 * frame, so there is nearly always a next position to glide toward.
 */
export class Playback {
  poses = new Float32Array(0);
  flags: Uint8Array = new Uint8Array(0);
  lights: Uint8Array = new Uint8Array(0);
  count = 0;

  private frames: Frame[] = [];
  private playhead = 0;

  push(frame: Frame) {
    const last = this.frames[this.frames.length - 1];
    if (last && frame.step === last.step) return; // paused
    if (last && (frame.step < last.step || frame.flags.length !== last.flags.length)) this.frames = [];
    this.frames.push(frame);
    if (this.frames.length === 1) this.playhead = frame.step;
    if (this.count !== frame.flags.length) {
      this.count = frame.flags.length;
      this.poses = frame.poses.slice();
    }
  }

  /** Forgets everything received. */
  clear() {
    this.frames = [];
    this.count = 0;
    this.poses = new Float32Array(0);
    this.flags = new Uint8Array(0);
    this.lights = new Uint8Array(0);
  }

  /** Moves time forward and updates poses, flags and lights. */
  advance(seconds: number, speed: number) {
    const { frames } = this;
    if (frames.length === 0) return;
    const newest = frames[frames.length - 1].step;
    const spacing = frames.length > 1 ? newest - frames[frames.length - 2].step : 1;

    // Aim to stay two frames behind; speed up or slow down a little to get there.
    const lag = newest - this.playhead - spacing * 2;
    if (lag > spacing * 10) this.playhead = newest - spacing * 2; // the tab was hidden
    const correction = Math.max(-0.5, Math.min(0.5, (lag / spacing) * 0.15));
    this.playhead = Math.min(newest, this.playhead + seconds * STEPS_PER_SECOND * speed * (1 + correction));

    while (frames.length > 2 && frames[1].step <= this.playhead) frames.shift();
    const from = frames[0];
    const to = frames[1] ?? from;
    const t = to === from ? 0 : Math.min(1, Math.max(0, (this.playhead - from.step) / (to.step - from.step)));

    const a = from.poses;
    const b = to.poses;
    for (let i = 0; i < a.length; i += 4) {
      this.poses[i] = a[i] + (b[i] - a[i]) * t;
      this.poses[i + 1] = a[i + 1] + (b[i + 1] - a[i + 1]) * t;
      this.poses[i + 2] = a[i + 2] + (b[i + 2] - a[i + 2]) * t;
      let turn = b[i + 3] - a[i + 3];
      if (turn > Math.PI) turn -= Math.PI * 2;
      else if (turn < -Math.PI) turn += Math.PI * 2;
      this.poses[i + 3] = a[i + 3] + turn * t;
    }
    this.flags = from.flags;
    this.lights = from.lights;
  }
}

const futures = [new Playback(), new Playback()];

export const playbackOf = (future: Future) => futures[future];
