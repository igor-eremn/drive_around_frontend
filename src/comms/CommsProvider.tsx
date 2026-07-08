import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CommsContext, type CommsLogEntry } from "./CommsContext";
import type { Building, Grid, LightState, Tile, TileDir, TileType } from "../store/grid";
import type { Agent } from "../store/useAppStore";
import { useAppStore } from "../store/useAppStore";

type Envelope = {
  type: string;
  data?: unknown;
};

function isTileType(value: unknown): value is TileType {
  return (
    value === "road" ||
    value === "house" ||
    value === "empty" ||
    value === "intersection"
  );
}

function isTileDir(value: unknown): value is TileDir {
  return (
    value === "N" ||
    value === "S" ||
    value === "E" ||
    value === "W" ||
    value === "NE" ||
    value === "NW" ||
    value === "SE" ||
    value === "SW"
  );
}

function isTile(value: unknown): value is Tile {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { type?: unknown; dir?: unknown };
  if (!isTileType(candidate.type)) return false;
  if (candidate.dir === undefined) return true;
  return isTileDir(candidate.dir);
}

function parseGridPayload(value: unknown): Grid | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as {
    width?: unknown;
    height?: unknown;
    tiles?: unknown;
  };

  if (typeof candidate.width !== "number" || typeof candidate.height !== "number") {
    return null;
  }
  if (!Array.isArray(candidate.tiles)) return null;
  if (candidate.tiles.length !== candidate.height) return null;

  for (const row of candidate.tiles) {
    if (!Array.isArray(row) || row.length !== candidate.width) return null;
    for (const tile of row) {
      if (!isTile(tile)) return null;
    }
  }

  return {
    width: candidate.width,
    height: candidate.height,
    tiles: candidate.tiles as Tile[][],
  };
}

function parseAgentsPayload(value: unknown): Agent[] | null {
  if (!Array.isArray(value)) return null;

  const agents: Agent[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const candidate = item as {
      id?: unknown;
      x?: unknown;
      y?: unknown;
    };
    if (
      typeof candidate.id !== "string" ||
      typeof candidate.x !== "number" ||
      typeof candidate.y !== "number"
    ) {
      return null;
    }

    agents.push({
      id: candidate.id,
      x: candidate.x,
      y: candidate.y,
    });
  }

  return agents;
}

function parseLightsPayload(value: unknown): LightState[] | null {
  if (!Array.isArray(value)) return null;

  const lights: LightState[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const candidate = item as {
      id?: unknown;
      x?: unknown;
      y?: unknown;
      green?: unknown;
      arms?: unknown;
    };
    if (
      typeof candidate.id !== "number" ||
      typeof candidate.x !== "number" ||
      typeof candidate.y !== "number"
    ) {
      return null;
    }
    if (
      candidate.green !== "EW" &&
      candidate.green !== "NS" &&
      candidate.green !== "none"
    ) {
      return null;
    }
    const arms = Array.isArray(candidate.arms)
      ? candidate.arms.filter(isTileDir)
      : [];

    lights.push({
      id: candidate.id,
      x: candidate.x,
      y: candidate.y,
      green: candidate.green,
      arms,
    });
  }

  return lights;
}

function parseBuildingsPayload(value: unknown): Building[] | null {
  if (!Array.isArray(value)) return null;

  const buildings: Building[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const c = item as Record<string, unknown>;
    if (
      typeof c.x !== "number" ||
      typeof c.y !== "number" ||
      typeof c.w !== "number" ||
      typeof c.d !== "number" ||
      typeof c.floors !== "number" ||
      typeof c.kind !== "number"
    ) {
      return null;
    }
    buildings.push({
      x: c.x,
      y: c.y,
      w: c.w,
      d: c.d,
      floors: c.floors,
      kind: c.kind,
    });
  }
  return buildings;
}

type CommsProviderProps = {
  children: ReactNode;
};

const WS_URL = import.meta.env.VITE_BACKEND_WS_URL ?? "ws://localhost:8080/ws";
const MAX_LOGS = 14;

export default function CommsProvider({ children }: CommsProviderProps) {
  const setGrid = useAppStore((state) => state.setGrid);
  const setAgents = useAppStore((state) => state.setAgents);
  const applyAgentsUpdate = useAppStore((state) => state.applyAgentsUpdate);
  const setLights = useAppStore((state) => state.setLights);
  const setBuildings = useAppStore((state) => state.setBuildings);
  const [connected, setConnected] = useState(false);
  const [connectionState, setConnectionState] = useState<
    "connecting" | "connected" | "disconnected" | "reconnecting"
  >("connecting");
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const [tickRateHz, setTickRateHz] = useState(1);
  const [simulationPaused, setSimulationPaused] = useState(false);
  const [lastRead, setLastRead] = useState("-");
  const [lastWrite, setLastWrite] = useState("-");
  const [lastAgentCoords, setLastAgentCoords] = useState("-");
  const [logs, setLogs] = useState<CommsLogEntry[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppedRef = useRef(false);
  const socketSessionRef = useRef(0);

  const addLog = (direction: CommsLogEntry["direction"], message: string) => {
    const entry: CommsLogEntry = {
      ts: new Date().toLocaleTimeString(),
      direction,
      message,
    };
    setLogs((prev) => [entry, ...prev].slice(0, MAX_LOGS));
  };

  const setTickRate = useCallback((nextRate: number) => {
    const bounded = Math.min(50, Math.max(1, Math.round(nextRate)));
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      addLog("state", "cannot set tick rate while disconnected");
      return;
    }

    ws.send(
      JSON.stringify({
        type: "simulation.set_tick_rate",
        data: { tickRateHz: bounded },
      }),
    );
    setLastWrite("simulation.set_tick_rate");
    addLog("write", `simulation.set_tick_rate=${bounded}`);
  }, []);

  const sendControlMessage = useCallback((type: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      addLog("state", `cannot send ${type} while disconnected`);
      return;
    }
    ws.send(JSON.stringify({ type, data: {} }));
    setLastWrite(type);
    addLog("write", type);
  }, []);

  const pauseSimulation = useCallback(() => sendControlMessage("simulation.pause"), [sendControlMessage]);
  const resumeSimulation = useCallback(() => sendControlMessage("simulation.resume"), [sendControlMessage]);
  const restartSimulation = useCallback(() => sendControlMessage("simulation.restart"), [sendControlMessage]);

  useEffect(() => {
    stoppedRef.current = false;

    const connect = (isRetry: boolean) => {
      setConnectionState(isRetry ? "reconnecting" : "connecting");
      addLog("state", isRetry ? "Reconnecting to backend" : "Connecting to backend");
      console.log("[comms] stage: connecting", WS_URL, isRetry ? "(retry)" : "");

      const ws = new WebSocket(WS_URL);
      const sessionId = socketSessionRef.current + 1;
      socketSessionRef.current = sessionId;
      wsRef.current = ws;

      ws.onopen = () => {
        if (sessionId !== socketSessionRef.current) return;
        setReconnectAttempt(0);
        setConnectionState("connected");
        addLog("state", "Connected");
        console.log("[comms] stage: connected");
        setConnected(true);
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }

        const requestMap: Envelope = { type: "grid.request", data: {} };
        const payload = JSON.stringify(requestMap);
        ws.send(payload);
        setLastWrite("grid.request");
        addLog("write", "grid.request");
        console.log("[comms] stage: requested map");
      };

      ws.onmessage = (event) => {
        if (sessionId !== socketSessionRef.current) return;
        // console.log("[comms] stage: message received", event.data);

        let envelope: Envelope;
        try {
          envelope = JSON.parse(event.data) as Envelope;
        } catch {
          addLog("read", "ignored non-json message");
          console.log("[comms] stage: message ignored (not json)");
          return;
        }

        setLastRead(envelope.type ?? "unknown");
        addLog("read", envelope.type ?? "unknown");

        if (envelope.type === "grid.init") {
          const grid = parseGridPayload(envelope.data);
          if (!grid) {
            addLog("read", "grid.init invalid payload");
            console.log("[comms] stage: grid.init invalid payload");
            return;
          }

          setGrid(grid);
          addLog("state", `grid saved ${grid.width}x${grid.height}`);
          console.log("[comms] stage: grid saved to zustand", grid);
          return;
        }

        if (envelope.type === "simulation.init") {
          if (
            typeof envelope.data === "object" &&
            envelope.data !== null &&
            "tickRateHz" in envelope.data &&
            typeof (envelope.data as { tickRateHz: unknown }).tickRateHz === "number"
          ) {
            const payload = envelope.data as {
              tickRateHz: number;
              paused?: unknown;
            };
            const rate = payload.tickRateHz;
            setTickRateHz(rate > 0 ? rate : 1);
            setSimulationPaused(payload.paused === true);
            addLog("state", `tickRateHz=${rate}, paused=${payload.paused === true}`);
            return;
          }

          addLog("read", "simulation.init invalid payload");
          return;
        }

        if (envelope.type === "buildings.init") {
          const buildings = parseBuildingsPayload(envelope.data);
          if (!buildings) {
            addLog("read", "buildings.init invalid payload");
            return;
          }
          setBuildings(buildings);
          addLog("state", `buildings saved count=${buildings.length}`);
          return;
        }

        if (envelope.type === "lights.init" || envelope.type === "lights.update") {
          const lights = parseLightsPayload(envelope.data);
          if (!lights) {
            addLog("read", `${envelope.type} invalid payload`);
            return;
          }
          setLights(lights);
          return;
        }

        if (envelope.type === "agents.init" || envelope.type === "agents.update") {
          const agents = parseAgentsPayload(envelope.data);
          if (!agents) {
            addLog("read", `${envelope.type} invalid payload`);
            console.log(`[comms] stage: ${envelope.type} invalid payload`);
            return;
          }

          if (envelope.type === "agents.init") {
            setAgents(agents);
          } else {
            applyAgentsUpdate(agents);
          }
          // With hundreds of agents a full coord dump is too expensive to
          // build every tick — keep a cheap summary instead.
          setLastAgentCoords(`${agents.length} agents`);
        }
      };

      ws.onerror = (event) => {
        if (sessionId !== socketSessionRef.current) return;
        addLog("state", "Socket error");
        console.log("[comms] stage: socket error", event);
      };

      ws.onclose = (event) => {
        if (sessionId !== socketSessionRef.current) return;
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setConnected(false);
        setConnectionState("disconnected");
        addLog("state", `Disconnected (${event.code})`);
        console.log("[comms] stage: disconnected", event.code, event.reason);

        if (stoppedRef.current) return;
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
        }

        setReconnectAttempt((prev) => {
          const next = prev + 1;
          const delayMs = Math.min(5000, 1000 * next);
          addLog("state", `Retry in ${delayMs}ms`);
          reconnectTimerRef.current = setTimeout(() => connect(true), delayMs);
          return next;
        });
      };
    };

    connect(false);

    return () => {
      stoppedRef.current = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [applyAgentsUpdate, setAgents, setGrid, setLights, setBuildings]);

  const value = useMemo(
    () => ({
      connected,
      connectionState,
      reconnectAttempt,
      tickRateHz,
      simulationPaused,
      setTickRate,
      pauseSimulation,
      resumeSimulation,
      restartSimulation,
      lastRead,
      lastWrite,
      lastAgentCoords,
      logs,
    }),
    [
      connected,
      connectionState,
      reconnectAttempt,
      tickRateHz,
      simulationPaused,
      setTickRate,
      pauseSimulation,
      resumeSimulation,
      restartSimulation,
      lastRead,
      lastWrite,
      lastAgentCoords,
      logs,
    ],
  );

  return <CommsContext.Provider value={value}>{children}</CommsContext.Provider>;
}
