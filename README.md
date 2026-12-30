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
| Click a car, type its number, or Surprise me | Follow it, and see what holds it up |
| Click a junction with traffic lights | See what the light sees, and why it stays or changes |
| Free, Chase, Above | Choose how the camera follows the car |
| Longest jam | Jump to the car it starts with |
| Drag, WASD or arrows | Move |
| Scroll, or R and F | Zoom |
| Right-drag, or Q and E | Turn |
| Look straight down, or Flat map | Turn the city into a plan with street names |
| Pause, 1× to 8× | Stop time, or speed it up |
| *Red glow under cars* | A jam of ten cars or more |
| Show traffic | Colour streets from green (free) to red (jammed) |
| Traffic settings | Number of cars, restart, and how many drivers avoid jams |
| Streets | Close streets, now or on a schedule, and reopen them |
| Smart lights | Switch every traffic light between the timer and the trained network |
| Compare | Split the city in two: smart lights and the timer, or a street open and closed |
| Which streets gained? | In a comparison: green streets have fewer cars standing, red ones more, grey ones no clear difference |
| Drag the red line | See more of either future |
| Esc | Stop following, close the traffic light card, or cancel closing a street |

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
