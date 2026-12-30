import { useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { MapControls } from "@react-three/drei";
import * as THREE from "three";
import { Night } from "./night";
import { CARS_EACH, LANGUAGES, SIZE, type Settings, type TeamUpdate, type Update } from "./settings";
import type { Mode } from "./mixedCity";
import "./languages.css";

type Latest = { teams: TeamUpdate[]; at: number };
type View = "street" | "whole";

const MIDDLE = new THREE.Vector3(SIZE / 2, 0, -SIZE / 2);
const BORDER = new THREE.Vector3(SIZE * 0.575, 0, -SIZE * 0.26); // where Go and Blood meet
const number = new Intl.NumberFormat("en");
const SPEEDS = [1, 3, 6];
const BUDGET: Record<Mode, number> = { time: 1, cars: 0.25 };

function City({ latest, speed, view }: { latest: RefObject<Latest | null>; speed: number; view: { name: View } }) {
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
      c.target.copy(BORDER);
      eye.position.set(BORDER.x - 170, 380, BORDER.z + 300);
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
      <MapControls ref={controls} minDistance={40} maxDistance={SIZE * 1.6} maxPolarAngle={1.42} zoomToCursor />
    </>
  );
}

const seconds = (s: number) => (s < 0.11 ? "in time" : `every ${s.toFixed(1)} s`);

/** What the numbers say, once there is something to say. */
function verdict(mode: Mode, teams: TeamUpdate[], budget: number) {
  const best = teams.reduce((a, b) => (b.count > a.count ? b : a));
  const [go] = teams;
  if (mode === "time") {
    if (teams.some((t) => t.ms < budget * 0.85)) return "More cars are still arriving.";
    return `${LANGUAGES[teams.indexOf(best)].name} drives ${(best.count / go.count).toFixed(1)} times as many cars as Go in the same time.`;
  }
  const slowest = teams.reduce((a, b) => (b.decides > a.decides ? b : a));
  const name = LANGUAGES[teams.indexOf(slowest)].name;
  if (slowest.decides < 0.11) return "Every language keeps up. Give them less time.";
  if (slowest.bumps === 0) return `${name} reacts late, but nobody bumps yet. Give them less time.`;
  return `${name} reacts only ${seconds(slowest.decides)}, so its cars bump into others.`;
}

/** One city, driven by several languages. It runs in the page and needs no server. */
export default function LanguageCity() {
  const [mode, setMode] = useState<Mode>("time");
  const [budget, setBudget] = useState(BUDGET.time);
  const [speed, setSpeed] = useState(6);
  const [paused, setPaused] = useState(false);
  const [view, setView] = useState<{ name: View }>({ name: "whole" });
  const [round, setRound] = useState(0);
  const [teams, setTeams] = useState<TeamUpdate[] | null>(null);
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
  useEffect(() => {
    const game = `${mode} ${round}`;
    const settings: Settings & { restart: boolean } = { mode, budget, speed: running, restart: started.current !== game };
    started.current = game;
    worker.current?.postMessage(settings);
  }, [mode, budget, running, round]);

  const choose = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setBudget(BUDGET[next]);
    setTeams(null);
  };
  const most = Math.max(1, ...(teams ?? []).map((t) => (mode === "time" ? t.count : t.bumps)));

  return (
    <>
      <Canvas dpr={Math.min(window.devicePixelRatio, 2)} camera={{ fov: 38, near: 5, far: SIZE * 4 }} gl={{ antialias: true, powerPreference: "high-performance" }} flat style={{ background: "#0a1024" }}>
        <color attach="background" args={["#0a1024"]} />
        <City latest={latest} speed={running} view={view} />
      </Canvas>
      <div className="hud night">
        <section className="card languages" aria-label="Languages">
          <h1>{mode === "time" ? "Which language fills the city?" : "Which language reacts too late?"}</h1>
          <p className="quiet">
            {mode === "time"
              ? "Every language has the same time to think. It gets more cars until that time is used up."
              : `Every language drives ${number.format(CARS_EACH)} cars. One that can't finish in time decides late. That only happens because this time is so short.`}
          </p>
          <ul>
            {LANGUAGES.map(({ name, color }, i) => {
              const team = teams?.[i];
              const value = team ? (mode === "time" ? team.count : team.bumps) : 0;
              return (
                <li key={name}>
                  <span>{name}</span>
                  <b>{number.format(value)}</b>
                  <small>{mode === "time" ? "cars" : `bumps, decides ${team ? seconds(team.decides) : ""}`}</small>
                  <i style={{ width: `${(value / most) * 100}%`, background: color }} />
                </li>
              );
            })}
          </ul>
          <p role="status">{error ? `It stopped: ${error}.` : teams ? verdict(mode, teams, budget) : "Loading three languages…"}</p>
          <label>
            <span>
              Time to think <b>{budget} ms per step</b>
            </span>
            <input type="range" min={0.05} max={2} step={0.05} value={budget} onChange={(e) => setBudget(e.target.valueAsNumber)} />
          </label>
          <a href="#">Back to the city that learned</a>
        </section>
        <div className="bottom">
          <p className="hint">All cars follow the same rules. Drag to move, scroll to zoom, right-drag to turn.</p>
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
            <button type="button" aria-pressed={mode === "time"} onClick={() => choose("time")}>Same time</button>
            <button type="button" aria-pressed={mode === "cars"} onClick={() => choose("cars")}>Same cars</button>
            <button type="button" onClick={() => setView({ name: "whole" })}>Whole city</button>
            <button type="button" onClick={() => setView({ name: "street" })}>Street level</button>
            <button type="button" onClick={() => { setTeams(null); setRound(round + 1); }}>Start again</button>
          </div>
        </div>
      </div>
    </>
  );
}
