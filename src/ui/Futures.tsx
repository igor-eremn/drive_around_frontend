import { useEffect, useState } from "react";
import { send } from "../net/connection";
import { useApp } from "../store";
import { changeName } from "./changeName";

/** The line between two futures. Drag it to see more of either. */
export function SplitLine() {
  const split = useApp((s) => s.server?.split);
  const city = useApp((s) => s.city);
  const at = useApp((s) => s.splitAt);
  if (!split) return null;
  const move = (share: number) => useApp.setState({ splitAt: Math.min(0.97, Math.max(0.03, share)) });
  return (
    <div className="split" style={{ left: `${at * 100}%` }}>
      <span className="side left">As it is</span>
      <span className="side right-side">{changeName(split, city)}</span>
      <div
        className="grip"
        role="slider"
        tabIndex={0}
        aria-label="Line between the two futures"
        aria-valuemin={3}
        aria-valuemax={97}
        aria-valuenow={Math.round(at * 100)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => e.buttons === 1 && move(e.clientX / window.innerWidth)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.stopPropagation(); // the camera uses the arrows too
          move(at + (e.key === "ArrowLeft" ? -0.02 : 0.02));
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 6l-6 6 6 6M15 6l6 6-6 6" />
        </svg>
      </div>
    </div>
  );
}

/** Starts a second future with one thing changed. */
export function WhatIf() {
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
        What if…
      </button>
      {open && (
        <div className="card menu">
          <button type="button" onClick={start(() => useApp.setState({ closing: "what-if", notice: null, selected: null, light: null, camera: "free", flat: true }))}>
            a street closes
          </button>
          {[100, 0].filter((share) => share !== server.navigation).map((share) => (
            <button key={share} type="button" onClick={start(() => {
              useApp.setState({ splitAt: 0.5 });
              send("splitNavigation", share);
            })}>
              {share ? "everyone" : "nobody"} avoids jams
            </button>
          ))}
          <button type="button" onClick={start(() => {
            useApp.setState({ splitAt: 0.5 });
            send("splitLights", server.learned ? 0 : 1);
          })}>
            {server.learned ? "a timer runs the lights" : "learned lights take over"}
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
