import { followAny } from "./follow";
import { useState, type FormEvent } from "react";
import { selectCar, send } from "../net/connection";
import type { CarDetail, Jam } from "../net/protocol";
import { carShapes } from "../scene/carGeometry";
import { useApp, type CameraMode } from "../store";

const CAMERAS: [CameraMode, string][] = [
  ["free", "Free"],
  ["chase", "Chase"],
  ["driver", "Driver"],
  ["top", "Above"],
];

const distance = (m: number) => (m < 950 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(1)} km`);
const duration = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

export function FindCar() {
  const total = useApp((s) => s.server?.cars);
  const [text, setText] = useState("");
  if (!total) return null;
  const id = Number(text) - 1;
  const valid = Number.isInteger(id) && id >= 0 && id < total;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    selectCar(id);
    useApp.setState({ camera: "chase" });
    setText("");
    (document.activeElement as HTMLElement | null)?.blur(); // give the keyboard back to the camera
  };
  return (
    <form className="card find" onSubmit={submit}>
      <input
        inputMode="numeric"
        aria-label={`Car number, 1 to ${total}`}
        placeholder={`Car 1 to ${total}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" disabled={!valid}>
        Follow
      </button>
      <button
        type="button"
        onClick={followAny}
      >
        Surprise me
      </button>
    </form>
  );
}

const WHY: Record<Jam["why"], string> = {
  light: "waits at a red light",
  crossing: "waits for cars crossing its path",
  yield: "gives way to oncoming traffic",
  full: "has no room on the street ahead",
  lane: "needs a gap in another lane",
  parking: "is pulling in to park",
  crash: "is at a crash",
  loop: "waits in a circle of cars that block each other",
  moving: "is moving again, so the queue is clearing",
};

/** Why the car isn't moving, and who the jam starts with. */
function JamStory({ jam, id }: { jam: Jam; id: number }) {
  const kinds = useApp((s) => s.city?.kinds);
  const first = jam.chain[jam.chain.length - 1];
  const others = jam.held - 1;
  if (first === id) {
    return (
      <p className="jam">
        It {WHY[jam.why]}.{others > 0 && ` ${others} more ${others === 1 ? "car waits" : "cars wait"} behind it.`}
      </p>
    );
  }
  const name = `${carShapes[kinds?.[first] ?? 0].name} ${first + 1}`;
  return (
    <div className="jam">
      <p>
        Stuck {jam.chain.length - 1} back. The jam starts on {jam.street} with {name}, which {WHY[jam.why]}.
      </p>
      <button type="button" onClick={() => selectCar(first)}>
        Go to {name}
      </button>
    </div>
  );
}

/** How the same car does in the other city. */
function twinStory(car: CarDetail, twin: CarDetail) {
  if (twin.finished > car.finished) return "In the other city it has already arrived.";
  if (twin.finished < car.finished) return "In the other city it is still on an earlier trip.";
  if (twin.parked) return "In the other city it hasn't left yet.";
  const sooner = car.seconds - twin.seconds;
  if (Math.abs(sooner) < 5) return "In the other city it is just as far.";
  return `In the other city it arrives ${duration(Math.abs(sooner))} ${sooner > 0 ? "sooner" : "later"}.`;
}

/** When the car will arrive, and how that changed since it was first asked. */
function Arrival({ car }: { car: CarDetail }) {
  const clock = useApp((s) => s.stats[s.future]?.seconds ?? 0);
  const [first] = useState({ at: clock + car.seconds, distance: car.distance });
  const late = clock + car.seconds - first.at;
  const done = 1 - car.distance / Math.max(1, first.distance);
  return (
    <div className="arrival">
      <p>
        Arrives in <b>{duration(car.seconds)}</b>
        {Math.abs(late) >= 10 && <span className={late > 0 ? "bad" : "good"}>, {duration(Math.abs(late))} {late > 0 ? "later" : "sooner"} than first expected</span>}
      </p>
      <div className="way" aria-hidden="true">
        <i style={{ width: `${Math.round(100 * Math.max(0, done))}%` }} />
      </div>
    </div>
  );
}

/** The selected car, on an index card pinned to the map. */
export function CarSign() {
  const selected = useApp((s) => s.selected);
  const car = useApp((s) => s.details[s.future]);
  const twin = useApp((s) => (s.server?.split ? s.details[1 - s.future] : null));
  const camera = useApp((s) => s.camera);
  if (selected === null) return null;
  const there = Boolean(car?.siren) && car!.distance < 10;

  return (
    <section className="card sign" aria-label={`Car ${selected + 1}`}>
      <header>
        <span>
          {car ? carShapes[car.kind].name : "Car"} {selected + 1}
          {car && car.line > 0 && `, line ${car.line}`}
        </span>
        <button type="button" onClick={() => selectCar(null)} aria-label="Stop following">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </header>
      <div className="panel">
        {car && (
          <>
            <div className="where">
              <strong>{car.target}</strong>
              {!car.parked && <strong>{distance(car.distance)}</strong>}
            </div>
            {car.parked ? (
              <p>
                {car.seconds < 0 ? "Parked until everyone has arrived" : `${car.line > 0 ? "At the stop" : "Parked"}, leaves in ${duration(car.seconds)}`}
              </p>
            ) : (
              <>
                <p>On {car.street}</p>
                {!there && <Arrival key={`${car.id} ${car.finished}`} car={car} />}
                <p>
                  {car.speed} km/h{!car.siren && `, stood still for ${duration(car.waited)}`}
                </p>
              </>
            )}
            {car.crashed && <p className="jam">It crashed. The lane is blocked until help has been there.</p>}
            {car.siren && <p className="jam">{there ? "At the crash, clearing the lane." : "On its way to a crash. The lights turn green for it, and others move aside."}</p>}
            {car.aside && <p>Moves aside, because an ambulance or police car is coming.</p>}
            {car.jam && !car.crashed && !car.siren && <JamStory jam={car.jam} id={car.id} />}
            {twin && !car.parked && <p className="twin">{twinStory(car, twin)}</p>}
          </>
        )}
        {car && !car.parked && !car.crashed && !car.siren && (
          <button type="button" className="disclosure" onClick={() => send("crash", selected)}>
            Make it crash
          </button>
        )}
        <div className="cameras" role="group" aria-label="Camera">
          {CAMERAS.map(([mode, label]) => (
            <button key={mode} type="button" aria-pressed={camera === mode} onClick={() => useApp.setState({ camera: mode })}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
