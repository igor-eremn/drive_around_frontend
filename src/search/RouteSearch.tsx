import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { City } from "../city/types";
import { Polyline } from "../city/polyline";
import { send } from "../net/connection";
import type { Run, Search } from "../net/protocol";
import { useApp } from "../store";
import { Notice } from "../ui/Futures";
import { drawCity, drawSearch, fit, flatten, type Flat } from "./map";
import { lengthOf, lookedAt, METHODS, minutes, result } from "./race";
import "./search.css";

const PACES: [name: string, steps: number][] = [["Slow", 8], ["Normal", 32], ["Fast", 120]]; // blocks per second
const ALL = Object.keys(METHODS) as Run["method"][];
const go = (start: number, goal: number) => send("search", start, { goal });
const number = new Intl.NumberFormat("en");

/** Two streets far enough apart to make it interesting. */
function someTrip(flat: Flat): [number, number] {
  for (;;) {
    const [a, b] = [0, 0].map(() => Math.floor(Math.random() * flat.ends.length));
    const away = Math.hypot(flat.ends[a][0] - flat.ends[b][0], flat.ends[a][1] - flat.ends[b][1]);
    if (away > 800 && away < 1300) return [a, b];
  }
}

/** Every method looks for the same way at the same pace, slow enough to watch. */
export default function RouteSearch() {
  const city = useApp((s) => s.city)!;
  const search = useApp((s) => s.search);
  const connected = useApp((s) => s.connected);
  const flat = useMemo(() => flatten(city), [city]);
  const [from, setFrom] = useState<number | null>(null); // picked, while the destination isn't
  const [shown, setShown] = useState(ALL);
  const [pace, setPace] = useState(32);

  useEffect(() => {
    go(...someTrip(flat));
    const leave = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [flat]);

  const pick = (link: number) => {
    if (from === null) setFrom(link);
    else if (link !== from) {
      setFrom(null);
      go(from, link);
    }
  };
  const race = from === null ? search : null;
  return (
    <Race
      key={race ? `${race.start} ${race.goal} ${race.runs[0].micros}` : "picking"}
      {...{ city, flat, from, pick, shown, pace, setPace, race, connected }}
      toggle={(m) => setShown((was) => (was.includes(m) ? (was.length > 1 ? was.filter((x) => x !== m) : was) : ALL.filter((x) => x === m || was.includes(x))))}
      again={() => {
        setFrom(null);
        go(...someTrip(flat));
      }}
    />
  );
}

const close = () => useApp.setState({ searching: false, search: null, notice: null });

type Props = {
  city: City;
  flat: Flat;
  from: number | null;
  pick: (link: number) => void;
  shown: Run["method"][];
  toggle: (method: Run["method"]) => void;
  pace: number;
  setPace: (pace: number) => void;
  race: Search | null;
  again: () => void;
  connected: boolean;
};

function Race({ city, flat, from, pick, shown, toggle, pace, setPace, race, again, connected }: Props) {
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const runs = race ? race.runs.filter((r) => shown.includes(r.method)) : [];
  const end = race ? lengthOf(race.runs) : 0;
  const over = race !== null && runs.every((r) => step >= r.visits.length / 2);
  const moving = race !== null && !paused && step < end;

  useEffect(() => {
    if (!moving) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      const passed = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      setStep((s) => Math.min(end, s + passed * pace));
      frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [moving, pace, end]);

  const most = Math.max(1, ...runs.map((r) => lookedAt(r, step)));
  const astar = race?.runs[0];
  return (
    <div className="hud night search">
      <section className="card languages" aria-label="Route search">
        <h1>How does a car find its way?</h1>
        <p className="quiet">Four methods look for a way through the same streets. Each looks at one block after another, all at the same pace. Click a street on any map to choose your own start.</p>
        <h2>Blocks looked at</h2>
        <ul>
          {shown.map((method) => {
            const run = runs.find((r) => r.method === method);
            const arrived = run && step >= run.visits.length / 2;
            return (
              <li key={method}>
                <span>{METHODS[method].name}</span>
                <small>{arrived && `${minutes(run.seconds)} to drive`}</small>
                <b>{run ? lookedAt(run, step) : 0}</b>
                <i style={{ width: `${run ? (100 * lookedAt(run, step)) / most : 0}%` }} className={arrived ? "arrived" : ""} />
              </li>
            );
          })}
        </ul>
        <p role="status" className="result">
          {!connected ? "Lost the simulation server. Reconnecting…" : from !== null ? "Now click the destination." : over ? result(runs) || "It has arrived." : race && "Searching…"}
        </p>
        {astar && (
          <p className="quiet">
            Driving times count the traffic right now. In reality the A* search took {(astar.micros / 1000).toFixed(2)} ms. Here you see it about{" "}
            {number.format(Number((astar.visits.length / 2 / pace / (astar.micros / 1e6)).toPrecision(1)))} times slower.
          </p>
        )}
        <button type="button" className="disclosure" onClick={close}>Back to the city</button>
      </section>
      <div className={`maps of-${shown.length}`}>
        {shown.map((method) => (
          <SearchMap
            key={method}
            {...{ city, flat, step, pick }}
            method={method}
            start={from ?? race?.start ?? null}
            goal={race?.goal ?? null}
            run={runs.find((r) => r.method === method) ?? null}
          />
        ))}
      </div>
      <div className="bottom">
        <Notice />
        <div className="card bar" role="toolbar" aria-label="Route search">
          <button type="button" className="play" disabled={!race || step >= end} onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d={paused ? "M4 2l10 6-10 6z" : "M3 2h4v12H3zM9 2h4v12H9z"} />
            </svg>
            {paused ? "Play" : "Pause"}
          </button>
          <div className="speeds" role="group" aria-label="Pace">
            {PACES.map(([name, steps]) => (
              <button key={name} type="button" aria-pressed={pace === steps} onClick={() => setPace(steps)}>{name}</button>
            ))}
          </div>
          <button type="button" disabled={!race} onClick={() => { setStep(0); setPaused(false); }}>Replay</button>
          <button type="button" onClick={again}>Another trip</button>
          <div className="speeds" role="group" aria-label="Methods">
            {ALL.map((m) => (
              <button key={m} type="button" aria-pressed={shown.includes(m)} onClick={() => toggle(m)}>{METHODS[m].name}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

type MapProps = { city: City; flat: Flat; method: Run["method"]; run: Run | null; step: number; start: number | null; goal: number | null; pick: (link: number) => void };

function SearchMap({ city, flat, method, run, step, start, goal, pick }: MapProps) {
  const base = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([{ contentRect: r }]) => setSize({ w: Math.floor(r.width), h: Math.floor(r.height) }));
    watch.observe(base.current!.parentElement!);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (!w || !h) return;
    for (const canvas of [base.current!, top.current!]) {
      canvas.width = w * window.devicePixelRatio;
      canvas.height = h * window.devicePixelRatio;
    }
    drawCity(base.current!.getContext("2d")!, flat, w, h);
  }, [flat, w, h]);
  useLayoutEffect(() => {
    if (w && h) drawSearch(top.current!.getContext("2d")!, flat, w, h, start, goal, run, step);
  }, [flat, w, h, start, goal, run, step]);

  const click = (e: MouseEvent) => {
    const at = top.current!.getBoundingClientRect();
    const { scale, left, top: above } = fit(flat, w, h);
    const [x, y] = [(e.clientX - at.left - left) / scale, (e.clientY - at.top - above) / scale];
    let [best, near] = [-1, 60]; // metres
    city.links.forEach((link, i) => {
      const d = new Polyline(link.path).distanceTo(x, y);
      if (d < near) [best, near] = [i, d];
    });
    if (best >= 0) pick(best);
  };
  return (
    <figure>
      <figcaption>
        <strong>{METHODS[method].name}</strong> {METHODS[method].idea}
      </figcaption>
      <div>
        <canvas ref={base} />
        <canvas ref={top} onClick={click} />
      </div>
    </figure>
  );
}
