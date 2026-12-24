import { useEffect } from "react";
import { connect } from "./net/connection";
import Scene from "./scene/Scene";
import { useApp } from "./store";
import { CarSign, FindCar } from "./ui/CarSign";
import { CityPlate, PlaybackBar } from "./ui/Controls";

export default function App() {
  const ready = useApp((s) => s.city !== null);
  const connected = useApp((s) => s.connected);
  const selected = useApp((s) => s.selected);
  useEffect(connect, []);

  return (
    <>
      <Scene />
      <div className="hud">
        <CityPlate />
        <div className="right">
          <FindCar />
          <CarSign />
        </div>
        {ready && connected && (
          <div className="bottom">
            {selected === null && <p className="hint">Click a car to follow it. Drag to move, scroll to zoom, right-drag to turn.</p>}
            <PlaybackBar />
          </div>
        )}
        {!connected && (
          <p className="plate notice" role="status">
            {ready ? "Lost the simulation server. Reconnecting…" : "Waiting for the simulation server on port 8080…"}
          </p>
        )}
      </div>
    </>
  );
}
