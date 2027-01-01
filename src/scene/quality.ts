/** 2 is everything, 1 has plain surfaces, 0 also fewer pixels and no glow. */
export type Level = 0 | 1 | 2;

const FULL = 2;
const GAIN = 1.15; // less is not worth plain graphics

/** Finds out how much detail the computer can draw, by trying. */
export class Quality {
  level: Level = FULL;
  private full = 0; // pictures per second with everything on
  private retries = 2;
  // shortcut: one finding for the whole visit, look again if slow computers ever keep everything
  private innocent = false;

  /** It has been too slow for a while. */
  tooSlow(fps: number): Level {
    if (this.innocent) return this.level;
    if (this.level === FULL) this.full = fps;
    if (this.level > 0) return (this.level = (this.level - 1) as Level);
    // Plain graphics did not help: something else sets the pace, like a browser that saves energy at 30.
    if (fps < this.full * GAIN) {
      this.innocent = true;
      this.level = FULL;
    }
    return this.level;
  }

  /** Worth another try? The computer may only have been busy for a moment. */
  get mayRetry() {
    return this.level < FULL && this.retries > 0;
  }

  retry(): Level {
    if (this.mayRetry) {
      this.retries--;
      this.level = (this.level + 1) as Level;
    }
    return this.level;
  }
}
