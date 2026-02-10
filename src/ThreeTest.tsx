import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useAppStore } from "./store/useAppStore";

function Box() {
  return (
    <mesh>
      <boxGeometry />
      <meshStandardMaterial />
    </mesh>
  );
}

export default function ThreeTest() {
  const count = useAppStore((s) => s.count);
  const increment = useAppStore((s) => s.increment);

  return (
    <>
      <button
        onClick={increment}
        style={{ position: "absolute", zIndex: 1 }}
      >
        Count: {count}
      </button>

      <Canvas style={{ height: "100vh" }}>
        <ambientLight />
        <Box />
        <OrbitControls />
        {/* <Stats /> */}
      </Canvas>
    </>
  );
}