import { useEffect } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import MapTiles from "./components/r3f/MapTiles";
import { useAppStore } from "./store/useAppStore";

const CAMERA_DISTANCE = Math.sqrt(200);


export default function App() {
  const grid = useAppStore((state) => state.grid);

  useEffect(() => {
    console.log("Current grid:", grid);
  }, [grid]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-sky-200 text-slate-900">
      <div className="sky-gradient pointer-events-none absolute inset-0">
        <div className="sky-cloud cloud-one" />
        <div className="sky-cloud cloud-two" />
        <div className="sky-cloud cloud-three" />
        <div className="sky-cloud cloud-four" />
      </div>
      <Canvas className="h-full w-full" camera={{ position: [6, 8, 10] }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 10, 5]} intensity={1.2} />
        <MapTiles />
        <OrbitControls
          target={[0, 0, 0]}
          enablePan={false}
          enableZoom={false}
          minDistance={CAMERA_DISTANCE}
          maxDistance={CAMERA_DISTANCE}
          minPolarAngle={0.2}
          maxPolarAngle={Math.PI / 2 - 0.5}
        />
      </Canvas>
    </div>
  );
}
