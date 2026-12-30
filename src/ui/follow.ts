import { selectCar } from "../net/connection";
import { useApp } from "../store";

/** Rides along with a random car. */
export function followAny() {
  selectCar(Math.floor(Math.random() * (useApp.getState().server?.cars ?? 1)));
  useApp.setState({ camera: "chase" });
}
