import { selectLight } from "../net/connection";
import type { Junction } from "../net/protocol";
import { lightColors } from "../scene/palette";
import { useApp } from "../store";
import { lightStory } from "./lightStory";

function Seen({ junction }: { junction: Junction }) {
  const { crowds, phase, green, since } = junction;
  const lamp = (i: number) => (i !== phase ? 0 : green ? 2 : 1);
  return (
    <table>
      <thead>
        <tr>
          <td />
          {crowds.map((c, i) => (
            <th key={i} scope="col">
              <span className="lamp" style={{ background: lightColors[lamp(i)] }} />
              {c.street}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Light</th>
          {crowds.map((_, i) => (
            <td key={i}>{i !== phase ? "red" : green ? `green ${since} s` : "changing"}</td>
          ))}
        </tr>
        <tr>
          <th scope="row">Cars within 80 m</th>
          {crowds.map((c, i) => <td key={i}>{c.near}</td>)}
        </tr>
        <tr>
          <th scope="row">Standing still</th>
          {crowds.map((c, i) => <td key={i}>{c.standing}</td>)}
        </tr>
        <tr>
          <th scope="row">Longest wait</th>
          {crowds.map((c, i) => <td key={i}>{c.longest} s</td>)}
        </tr>
        <tr>
          <th scope="row">Street ahead full</th>
          {crowds.map((c, i) => <td key={i}>{c.ahead}%</td>)}
        </tr>
      </tbody>
    </table>
  );
}

/** The selected traffic light: what it sees, what it does and why. */
export function LightSign() {
  const light = useApp((s) => s.light);
  const junction = useApp((s) => s.junctions[s.future]);
  const twin = useApp((s) => (s.server?.split ? s.junctions[1 - s.future] : null));
  if (light === null) return null;
  const story = junction && lightStory(junction);
  const other = twin && lightStory(twin);

  return (
    <section className="card sign light" aria-label="Traffic light">
      <header>
        <span>Traffic light</span>
        <button type="button" onClick={() => selectLight(null)} aria-label="Close">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </header>
      {junction && story && (
        <div className="panel">
          <strong className="does">{story.does}</strong>
          <p className="because">{story.because}</p>
          <Seen junction={junction} />
          {other && (
            <p className="twin">
              In the other future: {other.does[0].toLowerCase() + other.does.slice(1)}. {other.because}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
