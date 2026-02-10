import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Edges, OrbitControls } from "@react-three/drei";
import ClickTogglePanel from "./components/panels/ClickTogglePanel";

function Box({ onClick }: { onClick: () => void }) {
  return (
    <mesh onClick={onClick} position={[0, 0, 0]}>
      <boxGeometry />
      <meshStandardMaterial color="#e2e8f0" metalness={0.1} roughness={0.4} />
      <Edges color="#0f172a" />
    </mesh>
  );
}

export default function ThreeTest() {
  const [panelOpen, setPanelOpen] = useState(false);
  const togglePanel = () => setPanelOpen((open) => !open);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-100 text-slate-900">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-emerald-200/60 blur-3xl" />
        <div className="absolute right-0 top-16 h-[420px] w-[420px] rounded-full bg-sky-200/60 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-[520px] w-[520px] rounded-full bg-indigo-100/70 blur-3xl" />
      </div>
      <ClickTogglePanel open={panelOpen} onClose={() => setPanelOpen(false)} />

      <Canvas className="h-full w-full">
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 4, 2]} intensity={1} />
        <Box onClick={togglePanel} />
        <OrbitControls />
        {/* <Stats /> */}
      </Canvas>
    </div>
  );
}
