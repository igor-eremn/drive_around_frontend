import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { useApp } from "../store";
import CameraRig from "./CameraRig";
import Cars from "./Cars";
import CityMesh from "./CityMesh";
import Life from "./Life";
import { SelectedRoute, TrafficOverlay } from "./Overlays";
import { palette } from "./palette";
import Signals from "./Signals";

const SHARP = Math.min(window.devicePixelRatio, 2);

export default function Scene() {
  const city = useApp((s) => s.city);
  const showTraffic = useApp((s) => s.showTraffic);
  const [dpr, setDpr] = useState(SHARP);

  return (
    <Canvas
      dpr={dpr}
      camera={{ position: [-250, 560, 720], fov: 38, near: 40, far: 5000 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      shadows={{ type: THREE.PCFShadowMap, autoUpdate: false }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <color attach="background" args={[palette.sky]} />
      <fog attach="fog" args={[palette.sky, 1000, 2600]} />
      <hemisphereLight args={["#f3f3ef", "#cbbf9f", 2]} />
      <directionalLight
        color="#ffe9c9"
        intensity={2.4}
        position={[-840, 1080, 624]}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-1240}
        shadow-camera-right={1240}
        shadow-camera-top={1060}
        shadow-camera-bottom={-1060}
        shadow-camera-near={100}
        shadow-camera-far={2800}
        shadow-radius={1.8}
        shadow-normalBias={0.6}
        shadow-bias={-0.0004}
      />
      {city && (
        <>
          {/* Slow computers get fewer pixels. Under 10 fps the tab is just in the background. */}
          <PerformanceMonitor bounds={() => [40, 60]} onDecline={({ fps }) => fps > 10 && setDpr(1)} />
          <CityMesh city={city} />
          <Signals city={city} />
          <Life city={city} />
          <Cars city={city} />
          <SelectedRoute />
          {showTraffic && <TrafficOverlay city={city} />}
        </>
      )}
      <CameraRig />
    </Canvas>
  );
}
