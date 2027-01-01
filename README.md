# DriveAround frontend

The 3D view and controls for [DriveAround](https://github.com/igor-eremn/drive_around). React,
TypeScript, Three.js through react-three-fiber, and zustand.

```bash
npm install
npm run dev
```

It needs the [backend](https://github.com/igor-eremn/drive_around_backend) running on port 8080. To
use another address, set `VITE_BACKEND_WS_URL` (default `ws://localhost:8080/ws`).

![The city at night, with the panels](https://raw.githubusercontent.com/igor-eremn/drive_around/main/docs/images/night.jpg)

## Controls

| Input | Action |
|---|---|
| Click a car, type its number, or *Surprise me* | Follow it: its way, its arrival time, and what holds it up |
| Free, Chase, Driver, Above | Choose the camera. In Chase, Driver and Above, drag to look around and scroll to zoom |
| Make it crash | Wreck the car you follow. Works on a street, not in a junction |
| Click a junction with traffic lights | See what the light sees, and why it stays or changes |
| Longest jam, Crash on … | Jump there |
| Drag, WASD or arrows | Move |
| Scroll, or R and F | Zoom |
| Right-drag, or Q and E | Turn |
| Flat map, or look straight down | Turn the city into a plan with street names |
| Night | Switch between night and day |
| Rain | Start or stop it. Streets shine, drivers go slower and brake earlier |
| Rush hour | Everyone drives to work downtown, then home again, until you switch it off. The card counts who has arrived |
| Pause, 1× to 8× | Stop time, or speed it up |
| Show traffic | Colour streets from green (free) to red (jammed) |
| Traffic settings | Number of cars, how many drivers avoid jams, and crashes per hour |
| Streets | Close streets, now or on a schedule, and reopen them |
| Smart lights | Switch every traffic light between the timer and the trained network |
| Compare | Two cities side by side: smart lights and the timer, before and after training, or a street open and closed |
| Find a way | Watch A\*, Dijkstra, BFS and DFS look for the same way in slow motion. Click two streets to choose a trip, switch methods on and off, Esc to leave |
| Which streets gained? | In a comparison: green streets have fewer cars standing, red ones more |
| Esc | Stop following, close the traffic light card, or cancel closing a street |

## The language city

`http://localhost:5173/#languages` is a second city that needs no server. Its cars are driven by Go, Blood and JavaScript, all in the page.

| Input | Action |
|---|---|
| *(at the start)* | The speed test: all languages get equally many cars, more and more, until one needs over 1 ms to decide for all of them |
| Point at the graph | The time each language needed with that many cars |
| What if it's too slow? | Every language has 40,000 cars and too little time, so a slow one brakes late and its cars bump |
| Look closer | Down to the streets, and back |
| Start again | Repeat the test |

The code is in `src/languages/`. `mixedCity.ts` is the shared city, `brains.ts` connects the languages, `worker.ts` runs it all beside the page, and `night.ts` draws it.
`drivers/` holds the compiled programs; their source and `web/build.sh`, which updates them, are in
[go-against-blood](https://github.com/igor-eremn/drive_around/tree/main/experiments/go-against-blood). A test checks that all three decide exactly the same.

## From a message to the picture

```mermaid
flowchart LR
  ws["WebSocket"] -- "binary: every car" --> playback["net/playback<br/>curves between frames"]
  ws -- "JSON: numbers" --> store["store<br/>zustand"]
  playback --> cars["Cars<br/>bodies, lamps, beams"]
  playback --> trails["Trails<br/>the last 9 seconds of every car"]
  store --> ui["ui<br/>cards and charts"]
  cars --> side["Side<br/>what belongs to one city"]
  trails --> side
  side --> views["Views<br/>draws one city, or two halves"]
  model["model.ts<br/>streets and buildings, day or night"] --> views
```

- **Two cities:** the streets and buildings exist once. Cars, lights and routes live in a `Side`, one per city. `Views` draws the
  left half with one side visible and the right half with the other, from the same camera. A followed car is followed in both, wherever it is.
- **Light trails:** a texture remembers where every car was, 30 points over 9 seconds. The graphics card builds all 2,000 ribbons from it in one draw call.
- **Night:** `glowMap` paints every street lamp's light on the ground once, from above. The shader in `model.ts` adds moonlight, windows and reflections in the water.
- **Rain:** the same shader makes streets dark and lets them mirror the street lamps, most of all in puddles. The lamps of every car get a long smear toward the camera, and 7,000 drops fall around it.
- **Light in the air:** `lightCones.ts` puts a cone under every street lamp and in front of headlights nearby. They are faint on a dry night and clear in rain.
- **The last touch:** `finish.ts` takes the finished night picture, lets bright lights glow and makes shadows bluer and highlights warmer. By day, on the flat map and on slow computers it does nothing.
- **Surfaces:** `surfaces.ts` computes brick, concrete, plaster, asphalt, paving, grass and water from the place on the surface. There are no pictures to load. By day every wall has the windows that light up at night.
- **Cars up close:** within 100 m, wheels turn and steer, the body leans when braking and turning, and the windows show seats and a driver. Paint and glass mirror the buildings around.
- **Slow computers:** everyone starts with everything. Under 40 pictures per second, `Scene.tsx` first drops the surfaces, then the glow and the extra pixels. `quality.ts` decides, and brings them back if that did not help or the computer was only busy for a moment.

## Structure

| Path | Job |
|---|---|
| `src/net/` | Connection, message decoding, and smooth playback between server frames |
| `src/city/` | Types for the city, and paths sampled by distance |
| `src/scene/` | Everything in 3D. `*Geometry.ts` files build meshes; `.tsx` files show them. `model.ts` is the look by day and night, `Trails.tsx` the streaks, `Rain.tsx` the drops, `lightCones.ts` and `finish.ts` the light, `surfaces.ts` the materials, `Side.tsx` the two cities, `CameraRig.tsx` the cameras |
| `src/ui/` | Cards and charts. `history.ts` remembers the numbers for them, `compare.ts` words the results |
| `src/search/` | The route search: `map.ts` draws the flat maps, `race.ts` words the result |
| `src/languages/` | The language city, on its own |
| `src/store.ts` | Shared state. Car positions stay out of it: they change every frame |

## Checks

```bash
npm test && npm run lint && npm run build
```
