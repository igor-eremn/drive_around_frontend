import { ACC, bloodCity, CAR, LANE, type Brain } from "./brains.ts";

/**
 * test: all languages get more and more cars, equally many, until one can't decide for all of them in time. That one stops, the others go on.
 * late: every language has equally many cars. One that can't finish in time decides late.
 */
export type Mode = "test" | "late";

/** Steps in a row over the time before a language counts as full: a hiccup of the computer is no limit. */
const PATIENCE = 40;

/** Cars per junction where a language lives. The same for all, so its area shows how many cars it has. */
const DENSITY = 18;
/** Where the languages live, as a share of the city's width. The first one expects the fewest cars. */
export const HOMES = [[0.75, 0.24], [0.29, 0.29], [0.7, 0.7]];
const GOLDEN = [0.7548776662, 0.5698402910]; // spreads points evenly

/** Numbers per car in `draw`: x and y in metres, heading (plus 4 just after a bump), speed. */
export const DRAWN = 4;

export type Team = {
  brain: Brain;
  from: number; // its cars are numbered from here
  home: { x: number; y: number }; // in junctions
  count: number;
  /** Places tried for new cars so far. */
  placed: number;
  /** How long it thinks per step, and per car, in ms, smoothed. */
  ms: number;
  perCar: number;
  /** The car it goes on with when it couldn't finish. */
  next: number;
  /** Cars it decided for in the last step. */
  decided: number;
  bumps: number;
  /** Steps in a row that took too long. */
  over: number;
  /** It reached its limit in the test and gets no more cars. */
  full: boolean;
};

/**
 * One city whose cars are driven by different languages. The city moves the cars; a language
 * only decides how hard its own cars brake or accelerate. Each works on its own copy of the
 * city, and only its thinking is timed, not the copying.
 */
export class MixedCity {
  readonly teams: Team[];
  time = 0;
  /** Cars that every language should have in the test. */
  private target = 0;
  private readonly home;
  private readonly picture: number;
  private readonly share: number;
  private readonly width: number;
  private readonly lanes: number;
  private readonly cars: number;

  private constructor(home: Awaited<ReturnType<typeof bloodCity>>, brains: Brain[], share: number, width: number) {
    this.home = home;
    this.share = share;
    this.width = width;
    this.lanes = width * width * 4;
    this.cars = share * brains.length;
    this.picture = home.room(share * DRAWN * 4);
    this.teams = brains.map((brain, i) => ({ brain, from: i * share, home: { x: HOMES[i][0] * width, y: HOMES[i][1] * width }, placed: 0, count: 0, ms: 0, perCar: 0, next: 0, decided: 0, bumps: 0, over: 0, full: false }));
    this.clear();
  }

  /** share: the most cars one language can have. width: junctions along each side. */
  static async create(program: BufferSource, brains: Brain[], share: number, width: number) {
    return new MixedCity(await bloodCity(program, share * brains.length, width * width * 4), brains, share, width);
  }

  clear() {
    this.home.call.city_clear(this.home.lanes, this.lanes);
    this.time = this.target = 0;
    for (const team of this.teams) Object.assign(team, { count: 0, placed: 0, ms: 0, perCar: 0, next: 0, decided: 0, bumps: 0, over: 0, full: false });
  }

  /** How far a language has spread, in junctions. */
  private radius(team: Team) {
    return Math.sqrt(team.count / DENSITY / Math.PI) + 1;
  }

  /** Adds cars around the language's home, as far as there is room. */
  add(team: Team, wanted: number) {
    const { home, lanes, cars, width } = this;
    for (let i = 0, added = 0; i < wanted * 2 && added < wanted && team.count < this.share; i++) {
      const n = team.placed++;
      const away = this.radius(team) * Math.sqrt((n * GOLDEN[0]) % 1), angle = 2 * Math.PI * ((n * GOLDEN[1]) % 1);
      const x = Math.round(team.home.x + away * Math.cos(angle) + width) % width, y = Math.round(team.home.y + away * Math.sin(angle) + width) % width;
      const lane = (y * width + x) * 4 + (n % 4);
      if (!home.call.city_add(home.cars, cars, home.lanes, lanes, team.from + team.count, lane, width)) continue;
      team.count++;
      added++;
    }
  }

  /** One tenth of a second. budget: how long each language may think, in ms. */
  step(mode: Mode, budget: number) {
    const { home, teams, lanes, cars, time } = this;
    this.handOut();
    for (let i = 0; i < teams.length; i++) this.think(teams[(i + time) % teams.length], mode, budget); // take turns at going first
    for (const team of teams)
      home.call.city_drive(home.cars + team.from * CAR, team.count, home.acc + team.from * ACC, team.count, time, this.width, team.home.x, team.home.y, this.radius(team));
    if (mode === "late") for (const team of teams) team.bumps += home.call.city_bump(home.cars, cars, team.from, team.count, time);
    home.call.city_cross(home.cars, cars, home.lanes, lanes, this.width);
    if (mode === "test") this.grow(budget);
    this.time++;
  }

  /** Gives every language a fresh copy of the city. */
  private handOut() {
    const { home, teams, lanes } = this;
    const all = new Uint8Array(home.memory.buffer);
    for (const { brain } of teams) {
      const own = new Uint8Array(brain.memory.buffer);
      own.set(all.subarray(home.lanes, home.lanes + lanes * LANE), brain.lanes);
      for (const { from, count } of teams) own.set(all.subarray(home.cars + from * CAR, home.cars + (from + count) * CAR), brain.cars + from * CAR);
    }
  }

  private think(team: Team, mode: Mode, budget: number) {
    if (team.count === 0) return;
    // How many cars fit into the time is known from the steps before: the browser's clock is too coarse to look at it in between.
    const fits = team.perCar > 0 ? Math.max(1, Math.floor(budget / team.perCar)) : 1000;
    team.decided = mode === "test" ? team.count : Math.min(team.count, fits);
    const first = Math.min(team.decided, team.count - team.next), rest = team.decided - first;
    const start = performance.now();
    team.brain.think(team.from + team.next, first, this.time);
    if (rest > 0) team.brain.think(team.from, rest, this.time);
    const took = performance.now() - start;
    this.collect(team, team.next, first);
    this.collect(team, 0, rest);
    team.next = (team.next + team.decided) % team.count;
    team.ms += (took - team.ms) * 0.05;
    team.perCar += (took / team.decided - team.perCar) * (team.perCar > 0 ? 0.05 : 1);
  }

  private collect({ brain, from }: Team, first: number, count: number) {
    const at = (from + first) * ACC;
    new Uint8Array(this.home.memory.buffer).set(new Uint8Array(brain.memory.buffer, brain.acc + at, count * ACC), this.home.acc + at);
  }

  /** Gives everyone who is not full equally many cars, slowly enough that traffic settles. */
  private grow(budget: number) {
    if (this.teams.every((team) => team.full)) return;
    this.target += 20 + this.target * 0.0015;
    for (const team of this.teams) {
      if (team.full) continue;
      team.over = team.ms > budget ? team.over + 1 : 0;
      team.full = team.over >= PATIENCE || team.count >= this.share;
      if (!team.full) this.add(team, Math.floor(this.target) - team.count);
    }
  }

  /** What to draw of a team's cars, DRAWN numbers each. */
  draw({ from, count }: Team): Float32Array<ArrayBuffer> {
    const { home, picture } = this;
    home.call.city_dots(home.cars + from * CAR, count, this.width, this.time, picture, count * DRAWN);
    return new Float32Array(home.memory.buffer, picture, count * DRAWN).slice();
  }
}
