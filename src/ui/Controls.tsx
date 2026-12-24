import { useState } from "react";
import { send } from "../net/connection";
import { useApp } from "../store";

const SPEEDS = [1, 2, 4, 8];

/** Playback bar at the bottom of the screen. */
export function PlaybackBar() {
  const server = useApp((s) => s.server);
  const showTraffic = useApp((s) => s.showTraffic);
  if (!server) return null;
  return (
    <div className="plate bar" role="toolbar" aria-label="Simulation">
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
      <button type="button" aria-pressed={showTraffic} onClick={() => useApp.setState({ showTraffic: !showTraffic })}>
        Show traffic
      </button>
    </div>
  );
}

const number = new Intl.NumberFormat("en");

function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Live numbers and the settings that shape the traffic. */
export function CityPlate() {
  const stats = useApp((s) => s.stats);
  const server = useApp((s) => s.server);
  const [open, setOpen] = useState(false);
  const [cars, setCars] = useState<number | null>(null);
  if (!stats || !server) return null;

  const rows: [string, string][] = [
    ["Driving", number.format(stats.driving)],
    ["Standing still", number.format(stats.waiting)],
    ["Average speed", `${stats.avgSpeed} km/h`],
    ["Wait per trip", `${stats.avgWait} s`],
    ["Trips finished", number.format(stats.trips)],
    ["Running for", clock(stats.seconds)],
  ];
  return (
    <section className="plate city" aria-label="City traffic">
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="disclosure" aria-expanded={open} onClick={() => setOpen(!open)}>
        Traffic settings
      </button>
      {open && (
        <div className="settings">
          <label>
            <span>
              Cars <b>{cars ?? server.cars}</b>
            </span>
            <input
              type="range"
              min={50}
              max={server.maxCars}
              step={50}
              value={cars ?? server.cars}
              onChange={(e) => setCars(e.target.valueAsNumber)}
            />
          </label>
          <button
            type="button"
            className="solid"
            onClick={() => {
              if (cars === null || cars === server.cars) send("restart");
              else send("cars", cars);
              setCars(null);
            }}
          >
            {cars === null || cars === server.cars ? "Restart" : `Restart with ${cars} cars`}
          </button>
          <label className="check">
            <input type="checkbox" checked={server.trafficAware} onChange={(e) => send("trafficAware", e.target.checked ? 1 : 0)} />
            Drivers avoid traffic jams
          </label>
        </div>
      )}
    </section>
  );
}
