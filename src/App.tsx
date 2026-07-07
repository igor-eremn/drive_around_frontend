import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Stats } from "@react-three/drei";
import MapTiles from "./components/r3f/MapTiles";
import AgentLayer from "./components/r3f/AgentLayer";
import TrafficLightLayer from "./components/r3f/TrafficLightLayer";
import CameraRig from "./components/r3f/CameraRig";
import ClickTogglePanel from "./components/panels/ClickTogglePanel";
import ControlsPanel from "./components/panels/ControlsPanel";
import { useComms } from "./comms/CommsContext";
import { useAppStore } from "./store/useAppStore";


export default function App() {
  const grid = useAppStore((state) => state.grid);
  const [panelOpen, setPanelOpen] = useState(true);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [showPanelButton, setShowPanelButton] = useState(false);
  const [showControlsButton, setShowControlsButton] = useState(false);
  const comms = useComms();

  useEffect(() => {
    if (grid) {
      console.log("[app] stage: grid ready", grid.width, grid.height);
      return;
    }
    console.log("[app] stage: waiting for grid from backend");
  }, [grid]);

  useEffect(() => {
    let timer: number | undefined;
    if (!panelOpen) {
      timer = window.setTimeout(() => {
        setShowPanelButton(true);
      }, 320);
    } else {
      timer = window.setTimeout(() => {
        setShowPanelButton(false);
      }, 0);
    }
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [panelOpen]);

  useEffect(() => {
    let timer: number | undefined;
    if (!controlsOpen) {
      timer = window.setTimeout(() => {
        setShowControlsButton(true);
      }, 320);
    } else {
      timer = window.setTimeout(() => {
        setShowControlsButton(false);
      }, 0);
    }
    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [controlsOpen]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-sky-200 text-slate-900">
      {showPanelButton ? (
        <button
          type="button"
          onClick={() => setPanelOpen(true)}
          className="absolute left-4 top-4 z-20 rounded-md border border-slate-200 bg-white/90 px-3 py-1 text-sm font-semibold text-slate-700 shadow hover:bg-white"
        >
          Show Status
        </button>
      ) : null}
      {showControlsButton ? (
        <button
          type="button"
          onClick={() => setControlsOpen(true)}
          className="absolute right-4 top-4 z-20 rounded-md border border-slate-200 bg-white/90 px-3 py-1 text-sm font-semibold text-slate-700 shadow hover:bg-white"
          aria-label="Open controls"
        >
          Menu
        </button>
      ) : null}
      <ClickTogglePanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        connectionState={comms.connectionState}
        connected={comms.connected}
        reconnectAttempt={comms.reconnectAttempt}
        tickRateHz={comms.tickRateHz}
        lastRead={comms.lastRead}
        lastWrite={comms.lastWrite}
        lastAgentCoords={comms.lastAgentCoords}
        logs={comms.logs}
      />
      <ControlsPanel
        open={controlsOpen}
        onClose={() => setControlsOpen(false)}
        tickRateHz={comms.tickRateHz}
        onSetTickRate={comms.setTickRate}
        simulationPaused={comms.simulationPaused}
        onPause={comms.pauseSimulation}
        onResume={comms.resumeSimulation}
        onRestart={comms.restartSimulation}
      />
      <div className="sky-gradient pointer-events-none absolute inset-0">
        <div className="sky-cloud cloud-one" />
        <div className="sky-cloud cloud-two" />
        <div className="sky-cloud cloud-three" />
        <div className="sky-cloud cloud-four" />
      </div>
      <Canvas
        className="h-full w-full"
        camera={{ position: [0, 34, 30], far: 500 }}
      >
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 10, 5]} intensity={1.2} />
        <MapTiles />
        <AgentLayer tickRateHz={comms.tickRateHz} />
        <TrafficLightLayer />
        <CameraRig />
        <Stats />
      </Canvas>
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-md bg-white/70 px-3 py-1 text-[11px] font-medium text-slate-600">
        Drag: pan · Scroll/pinch: zoom · WASD/arrows: move · Q/E: rotate · R/F: zoom
      </div>
      {!grid ? (
        <div className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 rounded-md bg-white/70 px-3 py-1 text-xs font-semibold text-slate-700">
          Waiting for map from backend...
        </div>
      ) : null}
    </div>
  );
}
