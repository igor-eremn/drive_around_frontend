import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Stats } from "@react-three/drei";
import MapTiles from "./components/r3f/MapTiles";
import AgentLayer from "./components/r3f/AgentLayer";
import BuildingsLayer from "./components/r3f/BuildingsLayer";
import TrafficLightLayer from "./components/r3f/TrafficLightLayer";
import ParkingProgressLayer from "./components/r3f/ParkingProgressLayer";
import RouteLineLayer from "./components/r3f/RouteLineLayer";
import CameraRig from "./components/r3f/CameraRig";
import AgentPanel from "./components/panels/AgentPanel";
import ControlsPanel from "./components/panels/ControlsPanel";
import { useComms } from "./comms/CommsContext";
import { useAppStore } from "./store/useAppStore";

export default function App() {
  const grid = useAppStore((state) => state.grid);
  const selectedAgentId = useAppStore((state) => state.selectedAgentId);
  const [controlsOpen, setControlsOpen] = useState(true);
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
      <AgentPanel />
      <ControlsPanel
        open={controlsOpen}
        onClose={() => setControlsOpen(false)}
        tickRateHz={comms.tickRateHz}
        onSetTickRate={comms.setTickRate}
        simulationPaused={comms.simulationPaused}
        onPause={comms.pauseSimulation}
        onResume={comms.resumeSimulation}
        onRestart={comms.restartSimulation}
        connectionState={comms.connectionState}
        connected={comms.connected}
      />
      <div className="sky-gradient pointer-events-none absolute inset-0">
        <div className="sky-cloud cloud-one" />
        <div className="sky-cloud cloud-two" />
        <div className="sky-cloud cloud-three" />
        <div className="sky-cloud cloud-four" />
      </div>
      <Canvas
        className="h-full w-full"
        camera={{ position: [0, 120, 105], far: 1200 }}
      >
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 10, 5]} intensity={1.2} />
        <MapTiles />
        <BuildingsLayer />
        <AgentLayer tickRateHz={comms.tickRateHz} />
        <TrafficLightLayer />
        <ParkingProgressLayer />
        <RouteLineLayer />
        <CameraRig />
        <Stats />
      </Canvas>
      <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-md bg-white/70 px-3 py-1 text-[11px] font-medium text-slate-600">
        {selectedAgentId
          ? "Following car · switch camera in the left panel · R/F: distance"
          : "Drag: pan · Scroll/pinch: zoom · WASD/arrows: move · Q/E: rotate · R/F: zoom · Click a car to follow it"}
      </div>
      {!grid ? (
        <div className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 rounded-md bg-white/70 px-3 py-1 text-xs font-semibold text-slate-700">
          Waiting for map from backend...
        </div>
      ) : null}
    </div>
  );
}
