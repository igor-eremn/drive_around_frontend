import { useEffect } from "react";
import { connect } from "./net/connection";
import Scene from "./scene/Scene";
import RouteSearch from "./search/RouteSearch";
import { useApp } from "./store";
import { CarSign, FindCar } from "./ui/CarSign";
import { LightSign } from "./ui/LightSign";
import { Notice, Scoreboard, SideNames } from "./ui/Futures";
import { CityPlate, PlaybackBar } from "./ui/Controls";
import { StreetControl } from "./ui/Streets";
import { Welcome } from "./ui/Welcome";

export default function App() {
  const ready = useApp((s) => s.city !== null);
  const connected = useApp((s) => s.connected);
  const selected = useApp((s) => s.selected);
  const light = useApp((s) => s.light);
  const closing = useApp((s) => s.closing);
  const split = useApp((s) => Boolean(s.server?.split));
  const night = useApp((s) => s.night);
  const searching = useApp((s) => s.searching && s.city !== null);
  useEffect(connect, []);
  if (searching) {
    return (
      <>
        <Scene />
        <RouteSearch />
      </>
    );
  }

  return (
    <>
      <Scene />
      <div className={night ? "hud night" : "hud"}>
        <SideNames />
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
            {selected === null && light === null && !closing && !split && <Welcome />}
            <Scoreboard />
            <PlaybackBar />
          </div>
        )}
        {!connected && (
          <p className="card notice" role="status">
            {ready ? "Lost the simulation server. Reconnecting…" : "Waiting for the simulation server on port 8080…"}{" "}
            <a href="#languages">Try the language speed test, it needs no server</a>
          </p>
        )}
      </div>
    </>
  );
}
