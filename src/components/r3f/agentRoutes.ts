// Latest known planned route (grid cells, start to destination) per agent,
// as sent by the backend's sparse `agent.route.init` / `agent.route.update`
// messages. Kept outside React/zustand like agentVisuals: it's written by
// CommsProvider on arrival and read every frame by RouteLineLayer, which
// clips already-passed cells itself — neither side needs a re-render.
export type RouteCell = { x: number; y: number };

export const agentRoutes = new Map<string, RouteCell[]>();
