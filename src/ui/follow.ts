import { selectCar } from "../net/connection";
import { playbackOf } from "../net/playback";
import { Flag } from "../net/protocol";
import { useApp } from "../store";

/** Rides along with a random car that is on its way. */
export function followAny() {
  const { flags } = playbackOf(0);
  const driving = Array.from(flags.keys()).filter((id) => !(flags[id] & Flag.parked));
  selectCar(driving[Math.floor(Math.random() * driving.length)] ?? 0);
  useApp.setState({ camera: "chase" });
}
