import { useState } from "react";
import { send } from "../net/connection";
import { followAny } from "./follow";
import { useApp } from "../store";

const SEEN = "drive-around-welcome";

/** What the lights mean, and two good places to start. Once per browser. */
export function Welcome() {
  const [open, setOpen] = useState(() => localStorage.getItem(SEEN) === null);
  const server = useApp((s) => s.server);
  const night = useApp((s) => s.night);
  if (!open || !server || server.split) return <Hint />;
  const then = (go: () => void) => () => {
    localStorage.setItem(SEEN, "1");
    setOpen(false);
    go();
  };
  return (
    <section className="card welcome" aria-label="Start">
      <h1>{night ? "Every streak of light is a car on its way" : "A model city with real traffic"}</h1>
      <p>
        {night && "The red ones are waiting. "}The traffic lights run on a timer. The smart lights learned from
        practice when to switch.
      </p>
      <div className="keep">
        <button type="button" className="first" onClick={then(() => {
          send("splitLights", server.learned ? 0 : 1);
          send("speed", 8);
        })}>
          Compare both kinds of lights
        </button>
        <button type="button" onClick={then(followAny)}>Ride along with a car</button>
        <button type="button" onClick={then(() => {})}>Look around</button>
      </div>
    </section>
  );
}

const Hint = () => <p className="hint">Click a car to follow it, or a traffic light to see how it decides. Drag to move, scroll to zoom, right-drag to turn.</p>;
