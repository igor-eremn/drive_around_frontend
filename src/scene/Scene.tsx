import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { useApp } from "../store";
import CameraRig from "./CameraRig";
import Cars from "./Cars";
import CityMesh from "./CityMesh";
import Life from "./Life";
import { ClosedStreets, GainsOverlay, JamThread, SelectedLight, SelectedRoute, StreetPicker, TrafficOverlay } from "./Overlays";
import { setRich } from "./model";
import { palette } from "./palette";
import { Quality } from "./quality";
import Rain from "./Rain";
import Signals from "./Signals";
import { Side, Views } from "./Side";
import Trails, { Dusk } from "./Trails";
import type { Future } from "../net/protocol";

const SHARP = Math.min(window.devicePixelRatio, 2);

const RETRY = 60_000; // ms on plain graphics before trying more

const ONE: Future[] = [0];
const BOTH: Future[] = [0, 1];

export default function Scene() {
  const city = useApp((s) => s.city);
  const paint = useApp((s) => s.paint);
  const searching = useApp((s) => s.searching);
  const closing = useApp((s) => s.closing);
  const futures = useApp((s) => (s.server?.split ? BOTH : ONE));
  const [quality] = useState(() => new Quality());
  const [level, setLevel] = useState(quality.level);
  useEffect(() => {
    setRich(level === 2);
    if (!quality.mayRetry) return;
    const again = setTimeout(() => setLevel(quality.retry()), RETRY);
    return () => clearTimeout(again);
  }, [quality, level]);

  return (
    <Canvas
      dpr={level ? SHARP : 1}
      frameloop={searching ? "never" : "always"}
      camera={{ position: [-250, 560, 720], fov: 38, near: 40, far: 7000 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      shadows={{ type: THREE.PCFShadowMap, autoUpdate: false }}
      flat // the light is set so that white plaster in the sun is just white
    >
      <color attach="background" args={[palette.wall]} />
      <hemisphereLight args={["#f7f9ff", "#d6d4d0", 1.6]} />
      <directionalLight
        color="#fff6ea"
        intensity={2.5}
        position={[-840, 1080, 624]}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-1240}
        shadow-camera-right={1240}
        shadow-camera-top={1060}
        shadow-camera-bottom={-1060}
        shadow-camera-near={100}
        shadow-camera-far={2800}
        shadow-radius={2.6}
        shadow-normalBias={0.6}
        shadow-bias={-0.0004}
      />
      {city && (
        <>
          {/* Everyone starts with everything; a computer that cannot keep up steps down until it can. Under 10 fps the tab is just in the background. */}
          <PerformanceMonitor bounds={() => [40, 60]} onDecline={({ fps }) => fps > 10 && setLevel(quality.tooSlow(fps))} />
          <CityMesh city={city} />
          <Life city={city} />
          {futures.map((future) => (
            <Side key={future} future={future}>
              <Signals city={city} future={future} />
              <Cars city={city} future={future} />
              <Trails cars={city.kinds.length} future={future} />
              <SelectedRoute future={future} />
              <JamThread future={future} />
              <ClosedStreets city={city} future={future} />
              {paint === "traffic" && <TrafficOverlay city={city} future={future} />}
            </Side>
          ))}
          {paint === "gains" && <GainsOverlay city={city} />}
          <SelectedLight city={city} />
          {closing && <StreetPicker city={city} />}
        </>
      )}
      <CameraRig />
      <Dusk />
      <Rain />
      <Views rich={level > 0} />
    </Canvas>
  );
}
