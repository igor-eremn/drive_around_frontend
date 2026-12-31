import { useState } from "react";
import { LANGUAGES, LIMIT } from "./settings";

/** One language in the test: how long it thought with how many cars. */
export type Line = [cars: number, ms: number][];

const W = 364, H = 170, LEFT = 8, RIGHT = 10, TOP = 24, BOTTOM = 24;
const short = (cars: number) => (cars === 0 ? "0" : `${Math.round(cars / 1000)}k`);
const number = new Intl.NumberFormat("en");

/** The time at some number of cars, or null beyond the last measurement. */
function msAt(line: Line, cars: number) {
  const last = line.at(-1);
  if (!last || cars > last[0]) return null;
  return (line.find(([n]) => n >= cars) ?? last)[1];
}

/** Time to decide for all cars, as more cars arrive. A steep line is a slow language. */
export function TimeChart({ lines }: { lines: Line[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const most = Math.max(20_000, ...lines.map((line) => line.at(-1)?.[0] ?? 0));
  const tick = most > 60_000 ? 20_000 : 10_000;
  const top = LIMIT * 1.1;
  const x = (cars: number) => LEFT + (cars / most) * (W - LEFT - RIGHT);
  const y = (ms: number) => H - BOTTOM - (Math.min(ms, top) / top) * (H - TOP - BOTTOM);
  const at = hover === null ? null : lines.map((line) => msAt(line, hover));

  return (
    <figure className="timechart">
      <figcaption>
        Time needed to decide for all cars
        <span>{LANGUAGES.map(({ name, color }) => <span key={name}><i style={{ background: color }} />{name}</span>)}</span>
      </figcaption>
      <div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Thinking time of each language as cars are added. The numbers are in the list above."
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const cars = (((e.clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT) * most;
            setHover(Math.max(0, Math.min(most, cars)));
          }}
        >
          <line className="axis" x1={LEFT} x2={W - RIGHT} y1={y(0)} y2={y(0)} />
          {Array.from({ length: Math.floor(most / tick) + 1 }, (_, i) => i * tick).map((cars) => (
            <text key={cars} x={x(cars)} y={H - 7} textAnchor={cars === 0 ? "start" : "middle"}>{cars === 0 ? "0 cars" : short(cars)}</text>
          ))}
          <line className="limit" x1={LEFT} x2={W - RIGHT} y1={y(LIMIT)} y2={y(LIMIT)} />
          <text x={W / 2} y={13} textAnchor="middle">Limit: {LIMIT} ms</text>
          {hover !== null && <line className="axis" x1={x(hover)} x2={x(hover)} y1={TOP} y2={y(0)} />}
          {lines.map((line, i) => line.length > 1 && (
            <g key={LANGUAGES[i].name}>
              <polyline points={line.map(([cars, ms]) => `${x(cars).toFixed(1)},${y(ms).toFixed(1)}`).join(" ")} stroke={LANGUAGES[i].color} />
              <circle cx={x(line.at(-1)![0])} cy={y(line.at(-1)![1])} r="4.5" fill={LANGUAGES[i].color} />
            </g>
          ))}
        </svg>
        {hover !== null && at && (
          <div className="tip" style={hover < most / 2 ? { right: 0 } : { left: 0 }}>
            <span>{number.format(Math.round(hover / 100) * 100)} cars</span>
            {LANGUAGES.map(({ name, color }, i) => (
              <span key={name}><i style={{ background: color }} /><b>{at[i] === null ? "over" : `${at[i]!.toFixed(2)} ms`}</b> {name}</span>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
