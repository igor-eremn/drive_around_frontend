import { useApp } from "../store";
import { playback } from "./playback";
import { decodeFrame, type Command, type ServerMessage } from "./protocol";

const URL = import.meta.env.VITE_BACKEND_WS_URL ?? "ws://localhost:8080/ws";
const RETRY_MS = 1500;

let socket: WebSocket | null = null;

export function send(type: Command, value = 0) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, value }));
}

export function selectCar(id: number | null) {
  useApp.setState((s) => ({ selected: id, detail: null, camera: id === null ? "free" : s.camera }));
  send("watch", id ?? -1);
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
    };
    ws.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data === "string") receive(JSON.parse(data) as ServerMessage);
      else playback.push(decodeFrame(data));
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
      useApp.setState({ server: message.data });
      if ((useApp.getState().selected ?? 0) >= message.data.cars) selectCar(null);
      break;
    case "stats":
      useApp.setState({ stats: message.data });
      break;
    case "car":
      if (message.data.id === useApp.getState().selected) useApp.setState({ detail: message.data });
      break;
  }
}
