import { useEffect } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import MapTiles from "./components/r3f/MapTiles";
import { useAppStore } from "./store/useAppStore";

export default function App() {
  const grid = useAppStore((state) => state.grid);

  useEffect(() => {
    console.log("Current grid:", grid);
  }, [grid]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-100 text-slate-900">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-emerald-200/60 blur-3xl" />
        <div className="absolute right-0 top-16 h-[420px] w-[420px] rounded-full bg-sky-200/60 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-[520px] w-[520px] rounded-full bg-indigo-100/70 blur-3xl" />
      </div>
      <Canvas className="h-full w-full" camera={{ position: [6, 8, 10] }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 10, 5]} intensity={1.2} />
        <MapTiles />
        <OrbitControls />
      </Canvas>
    </div>
  );
}
