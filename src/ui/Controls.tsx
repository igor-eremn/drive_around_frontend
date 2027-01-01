import { useState } from "react";
import { selectCar, send } from "../net/connection";
import type { Crash, Rush } from "../net/protocol";
import { useApp } from "../store";
import { Compare } from "./Futures";
import { StreetsButton } from "./Streets";
import { StandingChart } from "./Trend";

const SPEEDS = [1, 2, 4, 8];

/** Playback bar at the bottom of the screen. */
export function PlaybackBar() {
  const server = useApp((s) => s.server);
  const paint = useApp((s) => s.paint);
  const flat = useApp((s) => s.flat);
  const night = useApp((s) => s.night);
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
      <button type="button" aria-pressed={night} onClick={() => useApp.setState({ night: !night })}>
        Night
      </button>
      <button type="button" aria-pressed={server.rain} onClick={() => send("rain", server.rain ? 0 : 1)}>
        Rain
      </button>
      <button type="button" aria-pressed={server.rush} onClick={() => send("rush", server.rush ? 0 : 1)}>
        Rush hour
      </button>
      <StreetsButton />
      {!server.split && (
        <button type="button" aria-pressed={server.learned} onClick={() => send("lights", server.learned ? 0 : 1)}>
          Smart lights
        </button>
      )}
      <Compare />
      <button type="button" onClick={() => useApp.setState({ searching: true, closing: null, notice: null })}>
        Find a way
      </button>
    </div>
  );
}

const number = new Intl.NumberFormat("en");

const cars = (n: number) => `${number.format(n)} ${n === 1 ? "car" : "cars"}`;

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Where the crashes are, and whether help is coming. */
function Crashes({ list }: { list: Crash[] }) {
  return list.slice(0, 3).map((c) => (
    <button key={c.car} type="button" className="worst" onClick={() => selectCar(c.arrived || c.helper < 0 ? c.car : c.helper, 0)}>
      Crash on {c.street}: {c.arrived ? "help is there" : c.helper < 0 ? "nobody free to help yet" : "help is on its way"}
    </button>
  ));
}

/** How many commuters have arrived. */
function RushHour({ rush }: { rush: Rush }) {
  const there = rush.to === "work" ? "at work" : "home again";
  return (
    <div className="rush">
      <p>
        <b>{number.format(rush.there)}</b> of {number.format(rush.all)} {there}
      </p>
      <div className="way" aria-hidden="true">
        <i style={{ width: `${(100 * rush.there) / rush.all}%` }} />
      </div>
      {rush.took > 0 && <p>The way {rush.to === "work" ? "home" : "to work"} took {clock(rush.took)}</p>}
    </div>
  );
}

/** Live numbers and the settings that shape the traffic. */
export function CityPlate() {
  const [stats] = useApp((s) => s.stats);
  const history = useApp((s) => s.history);
  const server = useApp((s) => s.server);
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState<number | null>(null);
  if (!stats || !server || server.split) return null;

  const rows: [label: string, value: string][] = [
    ["Driving", number.format(stats.driving)],
    ["Jams of 10 or more", number.format(stats.bigJams)],
    ["Average speed", `${stats.avgSpeed} km/h`],
    ["Wait per trip", `${stats.avgWait} s`],
    ["Trips finished", number.format(stats.trips)],
    ["Running for", clock(stats.seconds)],
  ];
  return (
    <section className="card city" aria-label="City traffic">
      <p className="now">
        <strong>{number.format(stats.waiting)}</strong> cars standing still
      </p>
      <StandingChart history={history} />
      {stats.rush && <RushHour rush={stats.rush} />}
      <table>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {stats.jam && (
        <button type="button" className="worst" onClick={() => selectCar(stats.jam!.chain[0])}>
          Longest jam: {cars(stats.jam.held)}, {stats.jam.street}
        </button>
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
      <a className="disclosure" href="#languages">How fast are programming languages?</a>
    </section>
  );
}
