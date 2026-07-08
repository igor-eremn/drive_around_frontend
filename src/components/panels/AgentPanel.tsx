import { useMemo } from "react";
import { useAppStore, type CameraMode } from "../../store/useAppStore";

const CAMERA_MODES: { mode: CameraMode; label: string; hint: string }[] = [
  { mode: "free", label: "Free", hint: "Drag to pan, scroll to zoom" },
  { mode: "top", label: "Top", hint: "Locked above the car, looking down" },
  { mode: "dynamic", label: "Dynamic", hint: "Third-person chase view" },
];

function AgentList() {
  const setSelectedAgent = useAppStore((state) => state.setSelectedAgent);
  const setCameraMode = useAppStore((state) => state.setCameraMode);
  // String selector: ids only change when agents spawn/despawn, so the list
  // does not re-render on every tick.
  const agentIdsKey = useAppStore((state) =>
    state.agents.map((agent) => agent.id).join(","),
  );
  const ids = useMemo(
    () => (agentIdsKey ? agentIdsKey.split(",") : []),
    [agentIdsKey],
  );

  const select = (id: string) => {
    setSelectedAgent(id);
    setCameraMode("top");
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Agents</h2>
        <span className="text-xs text-slate-500">{ids.length}</span>
      </div>
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto rounded-md bg-slate-100 p-2">
        {ids.length === 0 ? (
          <div className="p-2 text-sm text-slate-500">Waiting for agents…</div>
        ) : (
          <ul className="space-y-1">
            {ids.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => select(id)}
                  className="w-full rounded border border-transparent bg-white px-2 py-1.5 text-left text-sm text-slate-700 shadow-sm hover:border-sky-400"
                >
                  {id}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-2 text-xs text-slate-500">
        Click an agent (here or in the world) to lock the camera on it.
      </div>
    </>
  );
}

function AgentDetail({ agentId }: { agentId: string }) {
  const setSelectedAgent = useAppStore((state) => state.setSelectedAgent);
  const cameraMode = useAppStore((state) => state.cameraMode);
  const setCameraMode = useAppStore((state) => state.setCameraMode);
  const agent = useAppStore((state) =>
    state.agents.find((a) => a.id === agentId),
  );

  const close = () => {
    setSelectedAgent(null);
    setCameraMode("free");
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">{agentId}</h2>
        <button
          type="button"
          onClick={close}
          className="rounded-md border border-slate-200 px-2 py-1 text-xs uppercase tracking-wide text-slate-600 hover:text-slate-900"
        >
          Back
        </button>
      </div>

      <div className="mt-4 rounded-md bg-slate-100 p-3 text-sm text-slate-700">
        <div className="mb-1 font-semibold">Agent</div>
        <div>Tile: {agent ? `(${agent.x}, ${agent.y})` : "off-map"}</div>
      </div>

      <div className="mt-4 rounded-md bg-slate-100 p-3 text-sm text-slate-700">
        <div className="mb-2 font-semibold">Camera</div>
        <div className="flex gap-2">
          {CAMERA_MODES.map(({ mode, label }) => (
            <button
              key={mode}
              type="button"
              onClick={() => setCameraMode(mode)}
              className={[
                "flex-1 rounded border px-2 py-1.5 text-xs font-semibold",
                cameraMode === mode
                  ? "border-sky-500 bg-sky-500 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:border-slate-400",
              ].join(" ")}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-2 text-xs text-slate-500">
          {CAMERA_MODES.find((m) => m.mode === cameraMode)?.hint}
          {cameraMode !== "free" ? " · R/F: distance" : ""}
        </div>
      </div>
    </>
  );
}

export default function AgentPanel() {
  const selectedAgentId = useAppStore((state) => state.selectedAgentId);

  return (
    <aside className="fixed left-0 top-0 z-10 h-full w-72 border-r border-slate-200 bg-white/90 shadow-2xl backdrop-blur">
      <div className="flex h-full flex-col p-4">
        {selectedAgentId ? <AgentDetail agentId={selectedAgentId} /> : <AgentList />}
      </div>
    </aside>
  );
}
