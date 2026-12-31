import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, MapControls } from "@react-three/drei";
import * as THREE from "three";
import { Night } from "./night";
import { TimeChart, type Line } from "./TimeChart";
import { CARS_EACH, LANGUAGES, LIMIT, SIZE, type Settings, type TeamUpdate, type Update } from "./settings";
import { HOMES, type Mode } from "./mixedCity";
import "./languages.css";

type Latest = { teams: TeamUpdate[]; at: number };
type View = "street" | "whole";

const MIDDLE = new THREE.Vector3(SIZE / 2, 0, -SIZE / 2);
const CLOSE = new THREE.Vector3(SIZE * (HOMES[0][0] - 0.02), 0, -SIZE * (HOMES[0][1] + 0.01)); // among Go's cars, the first to be in trouble
const number = new Intl.NumberFormat("en");
const SPEEDS = [1, 3, 6];
const SHORT = 0.15; // ms per step when languages should be too slow

function City({ latest, speed, view, signs }: { latest: RefObject<Latest | null>; speed: number; view: { name: View }; signs: string[] }) {
  const night = useMemo(() => new Night(), []);
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const shown = useRef<Latest | null>(null);
  const eye = useThree((s) => s.camera);
  useEffect(() => () => night.dispose(), [night]);
  useEffect(() => {
    const c = controls.current!;
    if (view.name === "whole") {
      // Beside the panel, not under it.
      const aside = window.innerWidth > 900 ? SIZE * 0.13 : 0;
      c.target.set(MIDDLE.x - aside, 0, MIDDLE.z + SIZE * 0.06);
      eye.position.set(c.target.x, SIZE * 1.6, c.target.z + SIZE * 0.6);
    } else {
      c.target.copy(CLOSE);
      eye.position.set(CLOSE.x - 170, 380, CLOSE.z + 300);
    }
    c.update();
  }, [view, eye]);

  useFrame(({ size, camera }) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const c = controls.current!;
    c.target.x = THREE.MathUtils.clamp(c.target.x, 0, SIZE);
    c.target.z = THREE.MathUtils.clamp(c.target.z, -SIZE, 0);
    const away = camera.position.distanceTo(c.target);
    camera.near = Math.max(1, away / 60);
    camera.updateProjectionMatrix();
    const now = latest.current;
    if (now && now !== shown.current) {
      night.show(now.teams, c.target, away < 900);
      shown.current = now;
    }
    const later = now ? Math.min(((performance.now() - now.at) / 1000) * speed, 0.1) : 0;
    night.frame(later, (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / size.height, camera);
  });

  return (
    <>
      <primitive object={night.group} />
      {view.name === "whole" && signs.map((sign, i) => (
        <Html key={LANGUAGES[i].name} center zIndexRange={[1, 0]} position={[HOMES[i][0] * SIZE, 0, -HOMES[i][1] * SIZE]} className="sign-over">
          <strong>{LANGUAGES[i].name}</strong> {sign}
        </Html>
      ))}
      <MapControls ref={controls} minDistance={40} maxDistance={SIZE * 1.6} maxPolarAngle={1.42} zoomToCursor />
    </>
  );
}

/** The result in one or two sentences, once there is one. */
function result(mode: Mode, teams: TeamUpdate[]) {
  if (mode === "late") {
    const slowest = teams.reduce((a, b) => (b.decides > a.decides ? b : a));
    const name = LANGUAGES[teams.indexOf(slowest)].name;
    if (slowest.decides < 0.11) return "All three finish in time, so nobody bumps. Give them less time.";
    if (slowest.bumps === 0) return `${name} reacts late, but nobody has bumped yet. Give them less time.`;
    return `${name} is too slow: each of its cars looks up only every ${slowest.decides.toFixed(1)} seconds, and brakes too late.`;
  }
  const full = teams.filter((t) => t.full);
  if (full.length === 0) return "Everyone keeps up so far. More cars are coming.";
  const least = teams.reduce((a, b) => (b.count < a.count ? b : a));
  const loser = `${LANGUAGES[teams.indexOf(least)].name} reached its limit at ${number.format(least.count)} cars.`;
  if (full.length < teams.length) return `${loser} The others go on.`;
  const others = teams.map((t, i) => ({ name: LANGUAGES[i].name, times: t.count / least.count })).filter((o) => o.times > 1);
  return `Finished. ${others.map((o) => `${o.name} drives ${o.times.toFixed(1)} times`).join(" and ")} as many cars as ${LANGUAGES[teams.indexOf(least)].name}.`;
}

const EMPTY: Line[] = LANGUAGES.map(() => []);

/** One city, driven by several languages. It runs in the page and needs no server. */
export default function LanguageCity() {
  const [mode, setMode] = useState<Mode>("test");
  const [short, setShort] = useState(SHORT);
  const [speed, setSpeed] = useState(6);
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<{ name: View }>({ name: "whole" });
  const [round, setRound] = useState(0);
  const [teams, setTeams] = useState<TeamUpdate[] | null>(null);
  const [lines, setLines] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<Latest | null>(null);
  const worker = useRef<Worker | null>(null);
  const started = useRef<string | null>(null);
  const [hidden, setHidden] = useState(document.hidden);

  useEffect(() => {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    let shown = 0;
    w.onmessage = ({ data }: MessageEvent<Update>) => {
      if ("error" in data) return setError(data.error);
      const at = performance.now();
      latest.current = { teams: data.teams, at };
      if (at - shown < 250) return;
      shown = at;
      setTeams(data.teams);
      setLines((lines) =>
        lines.map((line, i): Line => {
          const { count, ms } = data.teams[i];
          const last = line.at(-1)?.[0] ?? 0;
          if (count < last) return [[count, ms]]; // a new round
          return count > last ? [...line, [count, ms]] : line;
        }),
      );
    };
    w.onerror = () => setError("the browser could not start it");
    const hide = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", hide);
    return () => {
      w.terminate();
      started.current = null;
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  const running = paused || hidden ? 0 : speed;
  const budget = mode === "test" ? LIMIT : short;
  useEffect(() => {
    const game = `${mode} ${round}`;
    const settings: Settings & { restart: boolean } = { mode, budget, speed: running, restart: started.current !== game };
    started.current = game;
    worker.current?.postMessage(settings);
  }, [mode, budget, running, round]);

  const again = (next: Mode) => {
    setMode(next);
    setRound(round + 1);
    setTeams(null);
    setLines(EMPTY);
    setPaused(false);
    setView({ name: "whole" });
  };
  const test = mode === "test";
  const most = Math.max(1, ...(teams ?? []).map((t) => (test ? t.count : t.bumps)));
  const signs = (teams ?? []).map((t) => (test ? `${number.format(t.count)} cars${t.full ? ", at its limit" : ""}` : `${number.format(t.bumps)} bumps`));

  return (
    <>
      <Canvas dpr={Math.min(window.devicePixelRatio, 2)} camera={{ fov: 38, near: 5, far: SIZE * 4 }} gl={{ antialias: true, powerPreference: "high-performance" }} flat style={{ background: "#0a1024" }}>
        <color attach="background" args={["#0a1024"]} />
        <City latest={latest} speed={running} view={view} signs={signs} />
      </Canvas>
      <div className="hud night">
        <section className="card languages" aria-label="Speed test">
          <h1>{test ? "How many cars can a programming language drive?" : "What if a language is too slow?"}</h1>
          <p className="quiet">
            {test
              ? `Three programs, written in different languages, drive the cars. For every car they decide again and again: speed up or brake? We keep adding cars until a program needs more than ${LIMIT} millisecond for all of them.`
              : `Each program drives ${number.format(CARS_EACH)} cars, but gets far too little time. Cars that wait too long for a decision run into the one ahead.`}
          </p>
          <h2>{test ? "Cars it can drive" : "Bumps"}</h2>
          <ul>
            {LANGUAGES.map(({ name, color }, i) => {
              const team = teams?.[i];
              const value = team ? (test ? team.count : team.bumps) : 0;
              return (
                <li key={name}>
                  <span>{name}</span>
                  <small>{team && (test ? (team.full ? "at its limit" : "keeping up") : team.decides < 0.11 ? "in time" : `decides every ${team.decides.toFixed(1)} s`)}</small>
                  <b>{number.format(value)}</b>
                  <i style={{ width: `${(value / most) * 100}%`, background: color }} />
                </li>
              );
            })}
          </ul>
          <p role="status" className="result">{error ? `It stopped: ${error}.` : teams ? result(mode, teams) : "Getting ready…"}</p>
          {test ? (
            <TimeChart lines={lines} />
          ) : (
            <label>
              <span>
                Time to decide <b>{short} ms per step</b>
              </span>
              <input type="range" min={0.05} max={2} step={0.05} value={short} onChange={(e) => setShort(e.target.valueAsNumber)} />
            </label>
          )}
          <p className="quiet">This is measured on your computer, inside the browser. {test && "Go is unusually slow there: as a normal program it is almost as fast as Blood. Every run differs a little."}</p>
          <a href="#">Back to the city that learned</a>
        </section>
        <div className="bottom">
          <div className="card bar" role="toolbar" aria-label="Simulation">
            <button type="button" className="play" onClick={() => setPaused(!paused)}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d={paused ? "M4 2l10 6-10 6z" : "M3 2h4v12H3zM9 2h4v12H9z"} />
              </svg>
              {paused ? "Play" : "Pause"}
            </button>
            <div className="speeds" role="group" aria-label="Speed">
              {SPEEDS.map((n) => (
                <button key={n} type="button" aria-pressed={speed === n} aria-label={`${n} times speed`} onClick={() => setSpeed(n)}>
                  {n}×
                </button>
              ))}
            </div>
            <button type="button" aria-pressed={view.name === "street"} onClick={() => setView({ name: view.name === "street" ? "whole" : "street" })}>
              Look closer
            </button>
            <button type="button" onClick={() => again(mode)}>Start again</button>
            <button type="button" onClick={() => again(test ? "late" : "test")}>{test ? "What if it's too slow?" : "Back to the speed test"}</button>
          </div>
        </div>
      </div>
    </>
  );
}
