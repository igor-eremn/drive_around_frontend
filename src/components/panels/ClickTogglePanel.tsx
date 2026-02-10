type ClickTogglePanelProps = {
  open: boolean;
  onClose: () => void;
};

export default function ClickTogglePanel({
  open,
  onClose,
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
          <h2 className="text-base font-semibold">Test Panel</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-2 py-1 text-xs uppercase tracking-wide text-slate-600 hover:text-slate-900"
          >
            Close
          </button>
        </div>
        <div className="mt-4 text-sm text-slate-600">
          Click the cube to toggle this panel.
        </div>
      </div>
    </aside>
  );
}
