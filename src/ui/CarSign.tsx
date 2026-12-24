import { useState, type FormEvent } from "react";
import { selectCar } from "../net/connection";
import { carShapes } from "../scene/carGeometry";
import { useApp, type CameraMode } from "../store";

const CAMERAS: [CameraMode, string][] = [
  ["free", "Free"],
  ["chase", "Chase"],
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
    <form className="plate find" onSubmit={submit}>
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
        onClick={() => {
          selectCar(Math.floor(Math.random() * total));
          useApp.setState({ camera: "chase" });
        }}
      >
        Surprise me
      </button>
    </form>
  );
}

/** The selected car, written like the guide signs above a highway. */
export function CarSign() {
  const selected = useApp((s) => s.selected);
  const car = useApp((s) => s.detail);
  const camera = useApp((s) => s.camera);
  if (selected === null) return null;

  return (
    <section className="sign" aria-label={`Car ${selected + 1}`}>
      <header>
        <span className="tab">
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
                {car.line > 0 ? "At the stop" : "Parked"}, leaves in {duration(car.seconds)}
              </p>
            ) : (
              <>
                <p>
                  On {car.street}, {duration(car.seconds)} to go
                </p>
                <p>
                  {car.speed} km/h, stood still for {duration(car.waited)}
                </p>
              </>
            )}
          </>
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
