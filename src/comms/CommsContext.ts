import { createContext, useContext } from "react";

export type CommsLogEntry = {
  ts: string;
  direction: "read" | "write" | "state";
  message: string;
};

export type CommsContextValue = {
  connected: boolean;
  connectionState: "connecting" | "connected" | "disconnected" | "reconnecting";
  reconnectAttempt: number;
  tickRateHz: number;
  lastRead: string;
  lastWrite: string;
  lastAgentCoords: string;
  logs: CommsLogEntry[];
};

export const CommsContext = createContext<CommsContextValue>({
  connected: false,
  connectionState: "disconnected",
  reconnectAttempt: 0,
  tickRateHz: 1,
  lastRead: "-",
  lastWrite: "-",
  lastAgentCoords: "-",
  logs: [],
});

export function useComms() {
  return useContext(CommsContext);
}
