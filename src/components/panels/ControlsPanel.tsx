import { useEffect, useState } from "react";

type ControlsPanelProps = {
  open: boolean;
  onClose: () => void;
  tickRateHz: number;
  onSetTickRate: (nextRate: number) => void;
  simulationPaused: boolean;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  connectionState: string;
  connected: boolean;
};

export default function ControlsPanel({
  open,
  onClose,
  tickRateHz,
  onSetTickRate,
  simulationPaused,
  onPause,
  onResume,
  onRestart,
  connectionState,
  connected,
}: ControlsPanelProps) {
  const [localRate, setLocalRate] = useState(tickRateHz);

  useEffect(() => {
    setLocalRate(tickRateHz);
  }, [tickRateHz]);

  const apply = (nextRate: number) => {
    const bounded = Math.min(50, Math.max(1, nextRate));
    setLocalRate(bounded);
    onSetTickRate(bounded);
  };

  return (
    <aside
      className={[
        "fixed right-0 top-0 z-10 h-full w-72 border-l border-slate-200 bg-white/90 shadow-2xl backdrop-blur",
        "transition-transform duration-300 ease-out",
        open ? "translate-x-0" : "translate-x-full",
      ].join(" ")}
    >
      <div className="flex h-full flex-col p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Controls</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-2 py-1 text-xs uppercase tracking-wide text-slate-600 hover:text-slate-900"
          >
            Close
          </button>
        </div>

        <div className="mt-4 rounded-md bg-slate-100 p-3 text-sm text-slate-700">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Socket</span>
            <span className={connected ? "text-emerald-700" : "text-rose-700"}>
              {connectionState}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-md bg-slate-100 p-3 text-sm text-slate-700">
          <div className="mb-2 font-semibold">Tick Rate (1..50)</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => apply(localRate - 1)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              -
            </button>
            <input
              type="number"
              min={1}
              max={50}
              value={localRate}
              onChange={(e) => setLocalRate(Number(e.target.value))}
              className="w-20 rounded border border-slate-300 px-2 py-1"
            />
            <button
              type="button"
              onClick={() => apply(localRate + 1)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => apply(localRate)}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              Apply
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-md bg-slate-100 p-3 text-sm text-slate-700">
          <div className="mb-2 font-semibold">Simulation</div>
          <div className="mb-2">
            Status: {simulationPaused ? "Paused" : "Running"}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onPause}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              Pause
            </button>
            <button
              type="button"
              onClick={onResume}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="rounded border border-slate-300 px-2 py-1 text-xs"
            >
              Restart
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
