import { send } from "../net/connection";
import type { Closure } from "../net/protocol";
import { useApp } from "../store";

const STARTS: [seconds: number, label: string][] = [[0, "now"], [60, "in 1 minute"], [120, "in 2 minutes"], [300, "in 5 minutes"], [600, "in 10 minutes"]];
const LASTS: [seconds: number, label: string][] = [[0, "when I reopen it"], [300, "after 5 minutes"], [600, "after 10 minutes"], [1800, "after 30 minutes"], [3600, "after 1 hour"]];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function progress(c: Closure) {
  if (c.state === "planned") return `Closes in ${clock(c.starts)}`;
  const until = c.ends < 0 ? "" : `, reopens in ${clock(c.ends)}`;
  if (c.state === "clearing") return `Emptying, ${c.inside} ${c.inside === 1 ? "car" : "cars"} left${until}`;
  return `Closed${until}`;
}

/** Closes and reopens streets, now or on a schedule. */
export function StreetControl() {
  const open = useApp((s) => s.streetsOpen);
  const closures = useApp((s) => s.stats[0]?.closures);
  const closing = useApp((s) => s.closing);
  const plan = useApp((s) => s.plan);
  const split = useApp((s) => Boolean(s.server?.split));
  if (!open || split || !closures) return null;
  const change = (next: Partial<typeof plan>) => useApp.setState({ plan: { ...plan, ...next } });
  return (
    <section className="card streets" aria-label="Street control">
      <h2>Street control</h2>
      {closures.length === 0 && <p className="note">All streets are open.</p>}
      <ul>
        {closures.map((c) => (
          <li key={c.id} className={c.state}>
            <div>
              <strong>{c.street}</strong>
              <p>{progress(c)}</p>
              {c.of > 1 && (
                <p className="note">
                  {c.blocks === c.of ? "The whole street" : `${c.blocks} of ${c.of} blocks`}
                  {c.blocks > 1 && c.blocks < c.of && ". The others can't close now."}
                </p>
              )}
            </div>
            <button type="button" onClick={() => send("reopen", c.id)}>
              {c.state === "planned" ? "Cancel" : "Reopen"}
            </button>
          </li>
        ))}
      </ul>
      <div className="plan">
        <label>
          Close
          <select value={plan.whole ? 1 : 0} onChange={(e) => change({ whole: e.target.value === "1" })}>
            <option value={0}>one block</option>
            <option value={1}>the whole street</option>
          </select>
        </label>
        <label>
          Start
          <Choice options={STARTS} value={plan.after} onChange={(after) => change({ after })} />
        </label>
        <label>
          Reopen
          <Choice options={LASTS} value={plan.lasting} onChange={(lasting) => change({ lasting })} />
        </label>
      </div>
      <button
        type="button"
        className="solid"
        onClick={() => useApp.setState(closing ? { closing: null } : { closing: "real", notice: null, selected: null, light: null, camera: "free", flat: true })}
      >
        {closing ? "Cancel" : "Choose the street on the map"}
      </button>
    </section>
  );
}

function Choice({ options, value, onChange }: { options: [number, string][]; value: number; onChange: (value: number) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {options.map(([seconds, label]) => (
        <option key={seconds} value={seconds}>
          {label}
        </option>
      ))}
    </select>
  );
}

/** Opens the panel, and says how many streets have a closure. */
export function StreetsButton() {
  const open = useApp((s) => s.streetsOpen);
  const count = useApp((s) => s.stats[0]?.closures.length ?? 0);
  const split = useApp((s) => Boolean(s.server?.split));
  if (split) return null;
  return (
    <button type="button" aria-pressed={open} onClick={() => useApp.setState({ streetsOpen: !open, closing: null })}>
      Streets{count > 0 ? ` (${count})` : ""}
    </button>
  );
}
