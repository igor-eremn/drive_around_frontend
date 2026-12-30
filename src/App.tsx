import { useEffect } from "react";
import { connect } from "./net/connection";
import Scene from "./scene/Scene";
import { useApp } from "./store";
import { CarSign, FindCar } from "./ui/CarSign";
import { LightSign } from "./ui/LightSign";
import { Notice, SplitLine } from "./ui/Futures";
import { CityPlate, PlaybackBar } from "./ui/Controls";
import { StreetControl } from "./ui/Streets";

export default function App() {
  const ready = useApp((s) => s.city !== null);
  const connected = useApp((s) => s.connected);
  const selected = useApp((s) => s.selected);
  const light = useApp((s) => s.light);
  const closing = useApp((s) => s.closing);
  const split = useApp((s) => Boolean(s.server?.split));
  useEffect(connect, []);

  return (
    <>
      <Scene />
      <SplitLine />
      <div className="hud">
        <div className="panels">
          <CityPlate />
          <StreetControl />
        </div>
        <div className="right">
          <FindCar />
          <CarSign />
          <LightSign />
        </div>
        {ready && connected && (
          <div className="bottom">
            <Notice />
            {closing && <p className="hint">Click the street to close, or press Esc to cancel.</p>}
            {selected === null && light === null && !closing && !split && <p className="hint">Click a car to follow it, or a traffic light to see how it decides. Drag to move, scroll to zoom, right-drag to turn.</p>}
            <PlaybackBar />
          </div>
        )}
        {!connected && (
          <p className="card notice" role="status">
            {ready ? "Lost the simulation server. Reconnecting…" : "Waiting for the simulation server on port 8080…"}
          </p>
        )}
      </div>
    </>
  );
}
