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

  /** The moment shown, in simulation steps. */
  get time() {
    return this.playhead;
  }

  private frames: Frame[] = [];
  private playhead = 0;
  private drift = 0; // how far behind schedule it runs, in frames, averaged

  push(frame: Frame) {
    const last = this.frames[this.frames.length - 1];
    if (last && frame.step === last.step) return; // paused
    if (last && (frame.step < last.step || frame.flags.length !== last.flags.length)) this.frames = [];
    this.frames.push(frame);
    if (this.frames.length === 1) [this.playhead, this.drift] = [frame.step, 0];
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

    // Aim to stay two frames behind; speed up or slow down a little to get
    // there. Averaged, or every arriving frame would jolt the clock.
    const lag = (newest - this.playhead) / spacing - 2;
    if (lag > 10) [this.playhead, this.drift] = [newest - spacing * 2, 0]; // the tab was hidden
    else this.drift += (lag - this.drift) * (1 - Math.exp(-seconds * 1.5));
    const correction = Math.max(-0.5, Math.min(0.5, this.drift * 0.2));
    this.playhead = Math.min(newest, this.playhead + seconds * STEPS_PER_SECOND * speed * (1 + correction));

    // Between the middles of two gaps, curve past the frame in between. Straight
    // lines from frame to frame would change speed and direction in jerks.
    while (frames.length > 2 && (frames[1].step + frames[2].step) / 2 <= this.playhead) frames.shift();
    const from = frames[0];
    const at = frames[1] ?? from;
    const to = frames[2] ?? at;
    const start = (from.step + at.step) / 2;
    const end = to === at ? at.step : (at.step + to.step) / 2;
    const t = end > start ? Math.min(1, Math.max(0, (this.playhead - start) / (end - start))) : 1;
    // Before the first curve there is only a straight line.
    const before = this.playhead < start ? 1 - Math.max(0, this.playhead - from.step) / (at.step - from.step) : (1 - t) ** 2 / 2;
    const after = to === at ? 0 : t ** 2 / 2;

    const [a, b, c] = [from.poses, at.poses, to.poses];
    for (let i = 0; i < b.length; i++) {
      let back = a[i] - b[i];
      let on = c[i] - b[i];
      if (i % 4 === 3) [back, on] = [shortTurn(back), shortTurn(on)];
      this.poses[i] = b[i] + back * before + on * after;
    }
    this.flags = at.flags;
    this.lights = at.lights;
  }
}

const shortTurn = (d: number) => (d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d);

const futures = [new Playback(), new Playback()];

export const playbackOf = (future: Future) => futures[future];
