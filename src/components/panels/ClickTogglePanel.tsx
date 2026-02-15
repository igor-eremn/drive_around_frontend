type ClickTogglePanelProps = {
  open: boolean;
  onClose: () => void;
  connectionState?: string;
  connected?: boolean;
  reconnectAttempt?: number;
  tickRateHz?: number;
  lastRead?: string;
  lastWrite?: string;
  lastAgentCoords?: string;
  logs?: Array<{
    ts: string;
    direction: "read" | "write" | "state";
    message: string;
  }>;
};

export default function ClickTogglePanel({
  open,
  onClose,
  connectionState = "disconnected",
  connected = false,
  reconnectAttempt = 0,
  tickRateHz = 1,
  lastRead = "-",
  lastWrite = "-",
  lastAgentCoords = "-",
  logs = [],
}: ClickTogglePanelProps) {
  return (
    <aside
      className={[
        "fixed left-0 top-0 z-10 h-full w-72 border-r border-slate-200 bg-white/90 shadow-2xl backdrop-blur",
        "transition-transform duration-300 ease-out",
        open ? "translate-x-0" : "-translate-x-full",
      ].join(" ")}
    >
      <div className="flex h-full flex-col p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Comms Status</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-2 py-1 text-xs uppercase tracking-wide text-slate-600 hover:text-slate-900"
          >
            Close
          </button>
        </div>
        <div className="mt-4 space-y-2 text-sm text-slate-700">
          <div className="rounded-md bg-slate-100 p-2">
            <div className="font-medium">Socket</div>
            <div className={connected ? "text-emerald-700" : "text-rose-700"}>
              {connectionState}
            </div>
          </div>
          <div className="rounded-md bg-slate-100 p-2">
            <div>Last write: {lastWrite}</div>
            <div>Last read: {lastRead}</div>
            <div>Retry count: {reconnectAttempt}</div>
            <div>Tick rate: {tickRateHz} Hz</div>
            <div className="mt-1 break-words">Agent coords: {lastAgentCoords}</div>
          </div>
        </div>
        <div className="mt-4 min-h-0 flex-1">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Activity
          </div>
          <div className="h-full overflow-auto rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-700">
            {logs.length === 0 ? (
              <div>No events yet.</div>
            ) : (
              logs.map((entry, idx) => (
                <div key={`${entry.ts}-${entry.message}-${idx}`} className="mb-1">
                  [{entry.ts}] {entry.direction}: {entry.message}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
