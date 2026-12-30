import type { Split } from "../net/protocol";
import type { Moment } from "./history";

const [WIDTH, HEIGHT] = [600, 100];

type Line = [seconds: number, value: number][];

/** Lines over time, from zero. The space between two of them is the difference the change makes. */
function Chart({ lines, classes, label }: { lines: Line[]; classes: string[]; label: string }) {
  const all = lines.flat();
  if (all.length < 2 * lines.length) return null;
  const from = Math.min(...all.map(([t]) => t));
  const to = Math.max(...all.map(([t]) => t));
  const top = 1.06 * Math.max(10, ...all.map(([, n]) => n));
  const at = ([t, n]: Line[number]) => `${(((t - from) / Math.max(1, to - from)) * WIDTH).toFixed(1)},${(HEIGHT - (n / top) * HEIGHT).toFixed(1)}`;
  const [first, second] = lines.map((line) => line.map(at));
  return (
    <svg className="trend" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon
        className={second ? "between" : "under"}
        points={second ? [...first, ...[...second].reverse()].join(" ") : [`0,${HEIGHT}`, ...first, `${WIDTH},${HEIGHT}`].join(" ")}
      />
      {[first, second].map((points, i) => points && <polyline key={i} className={classes[i]} points={points.join(" ")} />)}
    </svg>
  );
}

/** About 200 moments are enough for a line. The newest one is always there. */
function thin(history: Moment[]) {
  const step = Math.max(1, Math.floor(history.length / 200));
  return history.filter((_, i) => (history.length - 1 - i) % step === 0);
}

/** Cars standing still, in one city. */
export function StandingChart({ history }: { history: Moment[] }) {
  return <Chart lines={[thin(history).map((m) => [m.seconds, m.standing[0]])]} classes={["bad"]} label="Cars standing still over time" />;
}

/** Trips finished since the split, in both cities. */
export function TripsChart({ history, split, better }: { history: Moment[]; split: Split; better: 0 | 1 }) {
  const both = thin(history.filter((m) => m.trips[1] !== null));
  const line = (side: 0 | 1): Line => [[split.step / 10, 0], ...both.map((m): Line[number] => [m.seconds, m.trips[side]! - split.trips])];
  return <Chart lines={[line(0), line(1)]} classes={better ? ["bad", "good"] : ["good", "bad"]} label="Trips finished in both cities since they split" />;
}
