import { useEffect, useState } from "react";
import type { City } from "../city/types";
import { send } from "../net/connection";
import type { Rush, Split, Stats } from "../net/protocol";
import { useApp } from "../store";
import { better, further, gains, sideNames, tooEarly, verdict } from "./compare";
import { finalTest } from "./finalTest";
import { TripsChart } from "./Trend";

const number = new Intl.NumberFormat("en");

const span = (seconds: number) => (seconds < 5400 ? `${Math.round(seconds / 60)} minutes` : `${Math.round(seconds / 3600)} hours`);

/** Average over the trips finished since the split. */
function waitSince(s: Stats, split: Split) {
  const trips = s.trips - split.trips;
  return trips > 0 ? `${Math.round((s.waited - split.waited) / trips)} s` : "…";
}

/** The rush hour in one line. */
function rushLine({ to, there, all, took }: Rush) {
  const now = `${number.format(there)} of ${number.format(all)} ${to === "work" ? "at work" : "home again"}`;
  return took ? `${now}. The way ${to === "work" ? "home" : "to work"} took ${Math.round(took / 60)} min` : now;
}

/** The names of the two cities, above each. */
export function SideNames() {
  const split = useApp((s) => s.server?.split);
  const city = useApp((s) => s.city);
  const stats = useApp((s) => s.stats);
  if (!split) return null;
  const good = better(split);
  return (
    <div className="sides">
      {sideNames(split, city).map((name, i) => (
        <p key={name} className={i === good ? "good" : "bad"}>
          <strong>{name}</strong>
          {stats[i] && <span>{number.format(stats[i].trips - split.trips)} trips finished, {number.format(stats[i].waiting)} cars standing</span>}
          {stats[i]?.rush && <span>{rushLine(stats[i].rush)}</span>}
        </p>
      ))}
    </div>
  );
}

/** What the change does, as it happens: the chart, the verdict and what it means for the drivers. */
export function Scoreboard() {
  const split = useApp((s) => s.server?.split);
  const total = useApp((s) => s.server?.cars ?? 0);
  const city = useApp((s) => s.city);
  const [left, right] = useApp((s) => s.stats);
  const history = useApp((s) => s.history);
  const [details, setDetails] = useState(false);
  if (!split || !city || !left || !right) return null;
  const names = sideNames(split, city);
  const stats: [Stats, Stats] = [left, right];
  const since = history.filter((m) => m.seconds >= split.step / 10);
  const now = since.filter((m) => m.stood[1] !== null).at(-1);
  const saved = now ? (now.stood[0] - now.stood[1]!) * (better(split) ? 1 : -1) : 0;
  const { ahead, behind } = further(split, stats);
  const early = tooEarly(split, left);
  const rows: [label: string, value: (s: Stats) => string][] = [
    ["Wait on those trips", (s) => waitSince(s, split)],
    ["Average speed", (s) => `${s.avgSpeed} km/h`],
    ["Longest jam", (s) => `${s.jam?.held ?? 0} cars`],
    ["Jams of 10 or more", (s) => number.format(s.bigJams)],
  ];
  const keep = split.kind === "training" ? [] : split.kind === "lights" ? names.map((n) => `Keep ${n.toLowerCase()}`) : ["Keep it open", "Keep it closed"];
  return (
    <section className="card score" aria-label="Comparison">
      <p className="verdict" role="status">{verdict(split, names, stats)}</p>
      <TripsChart history={since} split={split} better={better(split)} />
      {!early && (
        <p className="meaning">
          <b className={saved >= 0 ? "good" : "bad"}>{span(Math.abs(saved))}</b> {saved >= 0 ? "less" : "more"} standing around, all cars together.{" "}
          <b>{number.format(ahead)}</b> drivers are further along, <b>{number.format(behind)}</b> are behind.
        </p>
      )}
      {details && (
        <>
          <table>
            <thead>
              <tr>
                <td />
                {names.map((name) => <th key={name} scope="col">{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value(left)}</td>
                  <td>{value(right)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">One run each, so small differences are chance.{split.kind === "lights" && ` ${finalTest(total)}`}</p>
        </>
      )}
      {!early && <StreetGains split={split} city={city} stats={stats} />}
      <div className="keep">
        <button type="button" aria-expanded={details} onClick={() => setDetails(!details)}>Details</button>
        {keep.map((text, i) => (
          <button key={text} type="button" onClick={() => send("keep", i)}>{text}</button>
        ))}
        {split.kind === "training" && <button type="button" onClick={() => send("keep", 1)}>Stop comparing</button>}
      </div>
    </section>
  );
}

/** Colours the streets by who gained, and says what the colours mean. */
function StreetGains({ split, city, stats }: { split: Split; city: City; stats: [Stats, Stats] }) {
  const on = useApp((s) => s.paint === "gains");
  const list = on ? gains(split, city, stats) : [];
  const clear = list.filter((g) => g.clear);
  const up = clear.filter((g) => g.cars < 0);
  const down = clear.filter((g) => g.cars > 0);
  return (
    <>
      {on && (
        <ul className="gains">
          <li className="better">
            <b>{up.length} streets better.</b>
            {up.length > 0 && ` ${up[0].street} most: ${Math.round(-up[0].cars)} fewer cars standing.`}
          </li>
          <li className="worse">
            <b>{down.length} worse.</b>
            {down.length > 0 && ` ${down.at(-1)!.street} most: ${Math.round(down.at(-1)!.cars)} more cars standing.`}
          </li>
          <li>
            <b>{list.length - clear.length} about the same.</b>
          </li>
        </ul>
      )}
      <button
        type="button"
        className="disclosure"
        aria-expanded={on}
        onClick={() => useApp.setState(on ? { paint: null } : { paint: "gains", flat: true, camera: "free" })}
      >
        Which streets gained?
      </button>
    </>
  );
}

/** Shows two futures side by side, with one thing changed in the second. */
export function Compare() {
  const server = useApp((s) => s.server);
  const closing = useApp((s) => s.closing === "what-if");
  const [open, setOpen] = useState(false);
  if (!server || server.split) return null;
  if (closing) {
    return (
      <button type="button" aria-pressed="true" onClick={() => useApp.setState({ closing: null })}>
        Cancel closing
      </button>
    );
  }
  const start = (go: () => void) => () => {
    setOpen(false);
    go();
  };
  return (
    <div className="what-if">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        Compare
      </button>
      {open && (
        <div className="card menu">
          <button type="button" onClick={start(() => send("splitLights", server.learned ? 0 : 1))}>
            Smart lights and the timer
          </button>
          <button type="button" onClick={start(() => send("splitTraining"))}>
            Smart lights, before and after training
          </button>
          <button type="button" onClick={start(() => useApp.setState({ closing: "what-if", notice: null, selected: null, light: null, camera: "free", flat: true }))}>
            A street, open and closed
          </button>
        </div>
      )}
    </div>
  );
}

export function Notice() {
  const notice = useApp((s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => useApp.setState({ notice: null }), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return notice && <p className="hint" role="status">{notice}</p>;
}
