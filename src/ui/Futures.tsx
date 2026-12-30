import { useEffect, useState } from "react";
import { send } from "../net/connection";
import { useApp } from "../store";
import { sideNames } from "./compare";

/** The line between two futures. Drag it to see more of either. */
export function SplitLine() {
  const split = useApp((s) => s.server?.split);
  const city = useApp((s) => s.city);
  const at = useApp((s) => s.splitAt);
  if (!split) return null;
  const move = (share: number) => useApp.setState({ splitAt: Math.min(0.97, Math.max(0.03, share)) });
  const names = sideNames(split, city);
  return (
    <div className="split" style={{ left: `${at * 100}%` }}>
      <span className="side left">{names[0]}</span>
      <span className="side right-side">{names[1]}</span>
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
          <button type="button" onClick={start(() => {
            useApp.setState({ splitAt: 0.5 });
            send("splitLights", server.learned ? 0 : 1);
          })}>
            Smart lights and the timer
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
