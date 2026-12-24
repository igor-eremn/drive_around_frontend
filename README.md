# DriveAround frontend

The 3D view and controls for [DriveAround](https://github.com/igor-eremn/drive_around). React,
TypeScript, Three.js through react-three-fiber, and zustand.

```bash
npm install
npm run dev
```

It needs the [backend](https://github.com/igor-eremn/drive_around_backend) running on port 8080. To
use another address, set `VITE_BACKEND_WS_URL` (default `ws://localhost:8080/ws`).

## Controls

| Input | Action |
|---|---|
| Click a car | Follow it, and see what holds it up |
| Drag, WASD or arrows | Move |
| Scroll, or R and F | Zoom |
| Right-drag, or Q and E | Turn |
| Look straight down, or Flat map | Turn the city into a plan with street names |
| Streets | Close streets, now or on a schedule, and reopen them |
| What if… | Split the city into two futures |
| Drag the red line | See more of either future |
| Esc | Stop following, or cancel closing a street |

## Structure

| Path | Job |
|---|---|
| `src/net/` | Connection, message decoding, and smooth playback between server frames |
| `src/city/` | Types for the city, and paths sampled by distance |
| `src/scene/` | Everything in 3D. `*Geometry.ts` files build meshes; `.tsx` files show them. `model.ts` is the look of the model, `Life.tsx` moves the pedestrians and boats |
| `src/ui/` | Panels |
| `src/store.ts` | Shared state. Car positions stay out of it: they change every frame |

## Checks

```bash
npm test && npm run lint && npm run build
```
