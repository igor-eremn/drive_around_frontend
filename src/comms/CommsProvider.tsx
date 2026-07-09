import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CommsContext } from "./CommsContext";
import type { Building, Grid, LightState, Tile, TileDir, TileType } from "../store/grid";
import type { Agent } from "../store/useAppStore";
import { useAppStore } from "../store/useAppStore";
import { agentRoutes, type RouteCell } from "../components/r3f/agentRoutes";

// NOTE: this provider deliberately keeps NO per-message React state (no log
// feed, no "last read" strings) and never console.logs message payloads.
// Both used to run on every tick: the state churn re-rendered the whole app
// several times per tick, and Chrome retains console.log'd objects forever,
// which leaked hundreds of MB per hour at higher tick rates.

type Envelope = {
  type: string;
  data?: unknown;
};

function isTileType(value: unknown): value is TileType {
  return (
    value === "road" ||
    value === "house" ||
    value === "empty" ||
    value === "intersection" ||
    value === "water" ||
    value === "parking" ||
    value === "park"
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
      state?: unknown;
      parkProgress?: unknown;
    };
    if (
      typeof candidate.id !== "string" ||
      typeof candidate.x !== "number" ||
      typeof candidate.y !== "number"
    ) {
      return null;
    }

    const agent: Agent = {
      id: candidate.id,
      x: candidate.x,
      y: candidate.y,
    };
    if (candidate.state === "driving" || candidate.state === "parking") {
      agent.state = candidate.state;
    }
    if (typeof candidate.parkProgress === "number") {
      agent.parkProgress = candidate.parkProgress;
    }
    agents.push(agent);
  }

  return agents;
}

function parseRoutesPayload(value: unknown): { id: string; cells: RouteCell[] }[] | null {
  if (!Array.isArray(value)) return null;

  const routes: { id: string; cells: RouteCell[] }[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const candidate = item as { id?: unknown; cells?: unknown };
    if (typeof candidate.id !== "string" || !Array.isArray(candidate.cells)) {
      return null;
    }

    const cells: RouteCell[] = [];
    for (const c of candidate.cells) {
      if (typeof c !== "object" || c === null) return null;
      const cc = c as { x?: unknown; y?: unknown };
      if (typeof cc.x !== "number" || typeof cc.y !== "number") return null;
      cells.push({ x: cc.x, y: cc.y });
    }
    routes.push({ id: candidate.id, cells });
  }

  return routes;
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
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppedRef = useRef(false);
  const socketSessionRef = useRef(0);

  const setTickRate = useCallback((nextRate: number) => {
    const bounded = Math.min(50, Math.max(1, Math.round(nextRate)));
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(
      JSON.stringify({
        type: "simulation.set_tick_rate",
        data: { tickRateHz: bounded },
      }),
    );
  }, []);

  const sendControlMessage = useCallback((type: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type, data: {} }));
  }, []);

  const pauseSimulation = useCallback(() => sendControlMessage("simulation.pause"), [sendControlMessage]);
  const resumeSimulation = useCallback(() => sendControlMessage("simulation.resume"), [sendControlMessage]);
  const restartSimulation = useCallback(() => sendControlMessage("simulation.restart"), [sendControlMessage]);

  useEffect(() => {
    stoppedRef.current = false;

    const connect = (isRetry: boolean) => {
      setConnectionState(isRetry ? "reconnecting" : "connecting");
      console.log("[comms] connecting", WS_URL, isRetry ? "(retry)" : "");

      const ws = new WebSocket(WS_URL);
      const sessionId = socketSessionRef.current + 1;
      socketSessionRef.current = sessionId;
      wsRef.current = ws;

      ws.onopen = () => {
        if (sessionId !== socketSessionRef.current) return;
        setReconnectAttempt(0);
        setConnectionState("connected");
        setConnected(true);
        console.log("[comms] connected, requesting map");
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }

        const requestMap: Envelope = { type: "grid.request", data: {} };
        ws.send(JSON.stringify(requestMap));
      };

      ws.onmessage = (event) => {
        if (sessionId !== socketSessionRef.current) return;

        let envelope: Envelope;
        try {
          envelope = JSON.parse(event.data) as Envelope;
        } catch {
          return;
        }

        switch (envelope.type) {
          case "grid.init": {
            const grid = parseGridPayload(envelope.data);
            if (grid) setGrid(grid);
            return;
          }
          case "simulation.init": {
            if (
              typeof envelope.data === "object" &&
              envelope.data !== null &&
              "tickRateHz" in envelope.data &&
              typeof (envelope.data as { tickRateHz: unknown }).tickRateHz === "number"
            ) {
              const payload = envelope.data as { tickRateHz: number; paused?: unknown };
              setTickRateHz(payload.tickRateHz > 0 ? payload.tickRateHz : 1);
              setSimulationPaused(payload.paused === true);
            }
            return;
          }
          case "buildings.init": {
            const buildings = parseBuildingsPayload(envelope.data);
            if (buildings) setBuildings(buildings);
            return;
          }
          case "lights.init":
          case "lights.update": {
            const lights = parseLightsPayload(envelope.data);
            if (lights) setLights(lights);
            return;
          }
          case "agents.init":
          case "agents.update": {
            const agents = parseAgentsPayload(envelope.data);
            if (!agents) return;
            if (envelope.type === "agents.init") {
              setAgents(agents);
            } else {
              applyAgentsUpdate(agents);
            }
            return;
          }
          case "agent.route.init":
          case "agent.route.update": {
            const routes = parseRoutesPayload(envelope.data);
            if (!routes) return;
            // Kept out of React state (see agentRoutes.ts) — sparse writes,
            // read fresh each frame by RouteLineLayer.
            for (const r of routes) {
              agentRoutes.set(r.id, r.cells);
            }
            return;
          }
          default:
            return;
        }
      };

      ws.onerror = () => {
        if (sessionId !== socketSessionRef.current) return;
        console.log("[comms] socket error");
      };

      ws.onclose = (event) => {
        if (sessionId !== socketSessionRef.current) return;
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setConnected(false);
        setConnectionState("disconnected");
        console.log("[comms] disconnected", event.code);

        if (stoppedRef.current) return;
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
        }

        setReconnectAttempt((prev) => {
          const next = prev + 1;
          const delayMs = Math.min(5000, 1000 * next);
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
    ],
  );

  return <CommsContext.Provider value={value}>{children}</CommsContext.Provider>;
}
