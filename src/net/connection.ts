import { useApp } from "../store";
import { remember } from "../ui/history";
import { playbackOf } from "./playback";
import { decodeFrame, type ClosurePlan, type Command, type Future, type ServerMessage } from "./protocol";

const URL = import.meta.env.VITE_BACKEND_WS_URL ?? "ws://localhost:8080/ws";
const RETRY_MS = 1500;

let socket: WebSocket | null = null;

export function send(type: Command, value = 0, plan?: ClosurePlan | { goal: number }) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, value, ...plan }));
}

export function selectCar(id: number | null, future: Future = useApp.getState().future) {
  useApp.setState((s) => ({ selected: id, light: null, future, details: [null, null], camera: id === null ? "free" : s.camera }));
  send("watch", id ?? -1);
  send("watchLight", -1);
}

export function selectLight(junction: number | null, future: Future = useApp.getState().future) {
  selectCar(null, future);
  useApp.setState({ light: junction, junctions: [null, null] });
  send("watchLight", junction ?? -1);
}

/** Connects, and keeps reconnecting until the returned function is called. */
export function connect(): () => void {
  let stopped = false;
  let retry: number | undefined;

  const open = () => {
    const ws = new WebSocket(URL);
    ws.binaryType = "arraybuffer";
    socket = ws;
    ws.onopen = () => {
      useApp.setState({ connected: true });
      send("watch", useApp.getState().selected ?? -1);
      send("watchLight", useApp.getState().light ?? -1);
    };
    ws.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data === "string") receive(JSON.parse(data) as ServerMessage);
      else {
        const frame = decodeFrame(data);
        playbackOf(frame.future).push(frame);
      }
    };
    ws.onclose = () => {
      if (stopped) return;
      useApp.setState({ connected: false });
      retry = window.setTimeout(open, RETRY_MS);
    };
  };
  open();

  return () => {
    stopped = true;
    window.clearTimeout(retry);
    socket?.close();
  };
}

function receive(message: ServerMessage) {
  switch (message.type) {
    case "city":
      // The city never changes; keep the first copy so a reconnect doesn't
      // rebuild every mesh.
      useApp.setState((s) => ({ city: s.city ?? message.data }));
      break;
    case "state":
      // The changed future ends, or starts at the present.
      if (!message.data.split) {
        playbackOf(1).clear();
        useApp.setState((s) => ({ paint: s.paint === "gains" ? null : s.paint, future: 0, stats: [s.stats[0], null], details: [s.details[0], null], junctions: [s.junctions[0], null] }));
      } else if (useApp.getState().server?.split?.step !== message.data.split.step) {
        playbackOf(1).clear();
        useApp.setState({ closing: null });
      }
      useApp.setState({ server: message.data });
      if ((useApp.getState().selected ?? 0) >= message.data.cars) selectCar(null);
      break;
    case "stats":
      useApp.setState((s) => ({ stats: replace(s.stats, message.data.future, message.data.about), history: remember(s.history, message.data.future, message.data.about) }));
      break;
    case "car":
      if (message.data.about.id !== useApp.getState().selected) break;
      useApp.setState((s) => ({ details: replace(s.details, message.data.future, message.data.about) }));
      break;
    case "junction":
      if (message.data.about.id !== useApp.getState().light) break;
      useApp.setState((s) => ({ junctions: replace(s.junctions, message.data.future, message.data.about) }));
      break;
    case "search":
      useApp.setState({ search: message.data });
      break;
    case "notice":
      useApp.setState({ notice: message.data });
      break;
  }
}

function replace<T>(pair: [T, T], future: Future, value: T): [T, T] {
  return future === 0 ? [value, pair[1]] : [pair[0], value];
}
