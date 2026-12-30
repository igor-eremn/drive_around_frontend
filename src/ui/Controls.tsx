import { useState } from "react";
import { selectCar, send } from "../net/connection";
import type { City } from "../city/types";
import type { Crash, Split, Stats } from "../net/protocol";
import { useApp } from "../store";
import { gains, sideNames, tooEarly, verdict } from "./compare";
import { finalTest } from "./finalTest";
import { Compare } from "./Futures";
import { StreetsButton } from "./Streets";

const SPEEDS = [1, 2, 4, 8];

/** Playback bar at the bottom of the screen. */
export function PlaybackBar() {
  const server = useApp((s) => s.server);
  const paint = useApp((s) => s.paint);
  const flat = useApp((s) => s.flat);
  const following = useApp((s) => s.selected !== null && s.camera !== "free");
  if (!server) return null;
  return (
    <div className="card bar" role="toolbar" aria-label="Simulation">
      <button type="button" className="play" onClick={() => send("paused", server.paused ? 0 : 1)}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={server.paused ? "M4 2l10 6-10 6z" : "M3 2h4v12H3zM9 2h4v12H9z"} />
        </svg>
        {server.paused ? "Play" : "Pause"}
      </button>
      <div className="speeds" role="group" aria-label="Speed">
        {SPEEDS.map((n) => (
          <button key={n} type="button" aria-pressed={server.speed === n} aria-label={`${n} times speed`} onClick={() => send("speed", n)}>
            {n}×
          </button>
        ))}
      </div>
      <button type="button" aria-pressed={paint === "traffic"} onClick={() => useApp.setState({ paint: paint === "traffic" ? null : "traffic" })}>
        Show traffic
      </button>
      <button type="button" aria-pressed={flat} disabled={following} onClick={() => useApp.setState({ flat: !flat })}>
        Flat map
      </button>
      <StreetsButton />
      {!server.split && (
        <button type="button" aria-pressed={server.learned} onClick={() => send("lights", server.learned ? 0 : 1)}>
          Smart lights
        </button>
      )}
      <Compare />
    </div>
  );
}

const number = new Intl.NumberFormat("en");

const cars = (n: number) => `${number.format(n)} ${n === 1 ? "car" : "cars"}`;

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Average over the trips finished since the split. */
function waitSince(s: Stats, split: Split) {
  const trips = s.trips - split.trips;
  return trips > 0 ? `${Math.round((s.waited - split.waited) / trips)} s` : "…";
}

/** Colours the streets by who gained, and says what the colours mean. */
function StreetGains({ split, city, stats }: { split: Split; city: City; stats: [Stats, Stats] }) {
  const on = useApp((s) => s.paint === "gains");
  const list = on ? gains(split, city, stats) : [];
  const clear = list.filter((g) => g.clear);
  const better = clear.filter((g) => g.cars < 0);
  const worse = clear.filter((g) => g.cars > 0);
  return (
    <>
      <button
        type="button"
        className="disclosure"
        aria-expanded={on}
        onClick={() => useApp.setState(on ? { paint: null } : { paint: "gains", flat: true, camera: "free" })}
      >
        Which streets gained?
      </button>
      {on && (
        <ul className="gains">
          <li className="better">
            <b>{better.length} better.</b>
            {better.length > 0 && ` ${better[0].street} most: ${Math.round(-better[0].cars)} fewer cars standing.`}
          </li>
          <li className="worse">
            <b>{worse.length} worse.</b>
            {worse.length > 0 && ` ${worse.at(-1)!.street} most: ${Math.round(worse.at(-1)!.cars)} more cars standing.`}
          </li>
          <li>
            <b>{list.length - clear.length} about the same.</b>
          </li>
        </ul>
      )}
    </>
  );
}

/** Where the crashes are, and whether help is coming. */
function Crashes({ list }: { list: Crash[] }) {
  return list.slice(0, 3).map((c) => (
    <button key={c.car} type="button" className="worst" onClick={() => selectCar(c.arrived || c.helper < 0 ? c.car : c.helper, 0)}>
      Crash on {c.street}: {c.arrived ? "help is there" : c.helper < 0 ? "nobody free to help yet" : "help is on its way"}
    </button>
  ));
}

/** Live numbers and the settings that shape the traffic. */
export function CityPlate() {
  const [stats, changed] = useApp((s) => s.stats);
  const city = useApp((s) => s.city);
  const server = useApp((s) => s.server);
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const [wanted, setWanted] = useState<number | null>(null);
  if (!stats || !server) return null;
  const names = server.split && sideNames(server.split, city);

  const rows: [label: string, value: (s: Stats) => string][] = server.split
    ? [
        ["Trips since then", (s) => number.format(s.trips - server.split!.trips)],
        ["Wait on those trips", (s) => waitSince(s, server.split!)],
        ["Standing still", (s) => number.format(s.waiting)],
        ["Average speed", (s) => `${s.avgSpeed} km/h`],
        ["Longest jam", (s) => cars(s.jam?.held ?? 0)],
        ["Jams of 10 or more", (s) => number.format(s.bigJams)],
      ]
    : [
        ["Driving", (s) => number.format(s.driving)],
        ["Standing still", (s) => number.format(s.waiting)],
        ["Jams of 10 or more", (s) => number.format(s.bigJams)],
        ["Average speed", (s) => `${s.avgSpeed} km/h`],
        ["Wait per trip", (s) => `${s.avgWait} s`],
        ["Trips finished", (s) => number.format(s.trips)],
        ["Running for", (s) => clock(s.seconds)],
      ];
  return (
    <section className={server.split ? "card city wide" : "card city"} aria-label="City traffic">
      {server.split && names && (
        <p className="verdict" role="status">{verdict(server.split, names, [stats, changed])}</p>
      )}
      {server.split && city && changed && !tooEarly(server.split, stats) && (
        <StreetGains split={server.split} city={city} stats={[stats, changed]} />
      )}
      {(!server.split || details) && <table>
        {names && (
          <thead>
            <tr>
              <td />
              {names.map((name) => <th key={name} scope="col">{name}</th>)}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value(stats)}</td>
              {server.split && <td>{changed ? value(changed) : "…"}</td>}
            </tr>
          ))}
        </tbody>
      </table>}
      {server.split ? (
        <>
          {details && <p className="note">One run each, so small differences are chance.{server.split.kind === "lights" && ` ${finalTest(server.cars)}`}</p>}
          <button type="button" className="disclosure" aria-expanded={details} onClick={() => setDetails(!details)}>
            Details
          </button>
          <div className="keep">
            <button type="button" onClick={() => send("keep", 0)}>
              {server.split.kind === "lights" ? `Keep ${names![0].toLowerCase()}` : "Keep it open"}
            </button>
            <button type="button" onClick={() => send("keep", 1)}>
              {server.split.kind === "lights" ? `Keep ${names![1].toLowerCase()}` : "Keep it closed"}
            </button>
          </div>
        </>
      ) : (
        stats.jam && (
          <button type="button" className="worst" onClick={() => selectCar(stats.jam!.chain[0])}>
            Longest jam: {cars(stats.jam.held)}, {stats.jam.street}
          </button>
        )
      )}
      <Crashes list={stats.crashes} />
      <button type="button" className="disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        Traffic settings
      </button>
      {open && (
        <div className="settings">
          <label>
            <span>
              Cars <b>{wanted ?? server.cars}</b>
            </span>
            <input
              type="range"
              min={50}
              max={server.maxCars}
              step={50}
              value={wanted ?? server.cars}
              onChange={(e) => setWanted(e.target.valueAsNumber)}
            />
          </label>
          <button
            type="button"
            className="solid"
            onClick={() => {
              if (wanted === null || wanted === server.cars) send("restart");
              else send("cars", wanted);
              setWanted(null);
            }}
          >
            {wanted === null || wanted === server.cars ? "Restart" : `Restart with ${wanted} cars`}
          </button>
          <label>
            <span>
              Drivers who avoid jams <b>{server.navigation}%</b>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={server.navigation}
              onChange={(e) => send("navigation", e.target.valueAsNumber)}
            />
          </label>
          <label>
            <span>
              Crashes per hour <b>{server.crashes}</b>
            </span>
            <input
              type="range"
              min={0}
              max={60}
              step={4}
              value={server.crashes}
              onChange={(e) => send("crashes", e.target.valueAsNumber)}
            />
          </label>
        </div>
      )}
    </section>
  );
}
