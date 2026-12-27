# Repository Audit — `INDIA ROAM` (`gta-india`)

> Scope: Complete read-only audit of the repository as it currently exists on disk. No source files were modified. Where runtime browser measurements could not be collected (no connected Chrome remote-debugging session in this environment), values are explicitly reported as **`unknown`**.

---

## 1. Stack, Folder Structure, and Game Loop

### Tech Stack ([package.json](file:///Users/atharavbalotra/gta/gta-india/package.json), [vite.config.ts](file:///Users/atharavbalotra/gta/gta-india/vite.config.ts), [tsconfig.json](file:///Users/atharavbalotra/gta/gta-india/tsconfig.json))
- **UI & Build:** React `^19.2.0`, React DOM `^19.2.0`, Vite `^7.0.0`, TypeScript `^5.9.0` (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`)
- **3D Rendering:** Three.js `^0.182.0`, `@react-three/fiber` `^9.8.2`
- **Listed but unused dependency:** `@react-three/drei` `^10.7.9` (zero imports anywhere in `src/`)
- **Styling & Icons:** Tailwind CSS `^4.1.0` via `@tailwindcss/vite`, `lucide-react` `^1.0.0`, external Google Fonts (`Space Grotesk`, `JetBrains Mono`) in [index.html](file:///Users/atharavbalotra/gta/gta-india/index.html)
- **Audio:** Zero-asset Web Audio API procedural synthesizer ([VehicleAudio.ts](file:///Users/atharavbalotra/gta/gta-india/src/engine/VehicleAudio.ts))
- **Persistence:** `localStorage` under key `india_roam_save_v2` ([MissionSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/gameplay/MissionSystem.ts))
- **Tests / Linting:** None (`package.json` only has `dev`, `build`, and `preview`)

### Folder Structure (`10,439` total lines across `src/` and root configs)
```text
/
├── index.html                  (21 lines)   Title, viewport, favicon, Google Fonts
├── vite.config.ts              (23 lines)   React + Tailwind plugins, manualChunks
├── package.json                (29 lines)   Dependencies & scripts
├── tsconfig.json                            Strict TS config
├── public/favicon.svg                       SVG compass favicon
└── src/
    ├── main.tsx                (10 lines)   React root mount
    ├── index.css               (118 lines)  Tailwind, glassmorphism, animations, RP text shadow
    ├── App.tsx                 (768 lines)  Canvas host, ErrorBoundary, Start/Loading/Photo/Garage/Settings UI
    ├── vite-env.d.ts           (1 line)
    ├── state/
    │   └── worldState.ts       (125 lines)  Shared mutable refs (vehicleState, skyState, upgradeState, touchInput, perfState)
    ├── world/
    │   ├── Biomes.ts           (699 lines)  India/Sri Lanka polygons, SDF, noise, biome weights, terrain color/height, street names
    │   ├── RoadNetwork.ts      (684 lines)  9 spline segments, spatial hash grid, flattening, ribbon builders, asphalt texture
    │   ├── IndiaMap.tsx        (342 lines)  Terrain mesh, GLSL ocean shader, road ribbons, Marine Drive promenade, Delhi plaza
    │   ├── Landmarks.tsx       (1362 lines) 7 monuments/bridges, instanced buildings, villas, palms, trees, bougainvillea, parked cars, streetlights
    │   ├── TrafficSystem.ts    (553 lines)  Arc-length road indexer, 38 AI vehicles, braking, horn yield, collision solver, static colliders
    │   ├── TrafficVehicles.tsx (384 lines)  4 procedural vehicle meshes (auto, truck, car, bike) + per-frame transform loop
    │   └── RoadProps.tsx       (484 lines)  7 NH gantries, Toll Plaza, km stones, 9 dhabas, blinking reflectors
    ├── engine/
    │   ├── DayNightSky.tsx     (327 lines)  GLSL sky dome, sun/moon/clouds/stars, directional light + shadows, hemi, fog
    │   ├── PlayerController.tsx(858 lines)  Thar-inspired 4x4 mesh, inputs, audio, mission/wanted ticks, headlights/brakes/flames
    │   ├── VehiclePhysics.ts   (409 lines)  Pure TS arcade-sim handling, 5-speed gearbox, drift slip, boost, slope sampling
    │   ├── VehicleAudio.ts     (438 lines)  Engine synth, turbo, screech, dirt, boost jet, shift/horn/thud/pickup/mission/police audio
    │   ├── CameraRig.tsx       (199 lines)  Title orbit, chase cam, drag orbit, wheel zoom, shake, FOV kick, Photo Mode capture
    │   └── PerformanceGuard.ts (94 lines)   First-render callback + adaptive DPR/shadow downgrade on low FPS
    ├── gameplay/
    │   ├── MissionSystem.ts    (567 lines)  4 missions, 16 cash pickups, paint/boost shop, XP/level, localStorage save, toast queue
    │   ├── WantedSystem.ts     (224 lines)  0–5 stars heat system, 2 pursuing police interceptors, 15s escape cooldown
    │   └── MissionMarkers.tsx  (284 lines)  Idle beacons, checkpoint arch, cash token rings, police interceptor meshes
    ├── effects/
    │   ├── TireMarks.tsx       (231 lines)  900-segment GPU-faded skid mark ring buffer
    │   └── Particles.tsx       (287 lines)  Dual InstancedMesh pools (120 smoke + 110 dust/snow/spark)
    └── ui/
        ├── HUD.tsx             (267 lines)  Top-left RP strip + street name, bottom-center status/XP bars, bottom-right arc speedo
        ├── MiniMap.tsx         (367 lines)  Bottom-left 196×196 zoomed square street-grid SVG radar + N badge + Fast Travel
        ├── MobileControls.tsx  (136 lines)  On-screen touch controls for touch devices / <768px
        ├── PhotoMode.tsx       (103 lines)  Minimal free-cam photo strip (lighting, FOV, Capture PNG)
        └── RegionBanner.tsx    (45 lines)   DEAD/UNUSED component (no longer imported anywhere)
```

### Game Loop
- **Main 3D loop (R3F `useFrame`):**
  - `PerformanceGuard` counts frames for the initial 2-frame reveal, then samples FPS every `1.2s` to step down DPR (`1.5 → 1.25 → 1.0`) or shadow tier (`high → medium → low`).
  - `DayNightSky` updates `skyState` (time, solar vector, `nightFactor`, fog, sky uniforms, snapped shadow camera).
  - `IndiaMap` advances ocean `uTime` and syncs water shader colors to `skyState`.
  - `Landmarks`, `RoadProps`, `TrafficVehicles`, and `MissionMarkers` animate dusk/night emissives, beacon rotations, lighthouse beam, India Gate flame, police sirens, and step `stepTrafficSystem()` (unless `perfState.pauseWorld` is true in Photo Mode).
  - `PlayerController` merges keyboard + `touchInput`, runs `stepVehiclePhysics()` (which calls `resolvePlayerCollisions()`), handles horn/reset/interact/paint/headlights/exhaust flames, steps `stepMissionSystem()` and `stepWantedSystem()` (when started and unpaused), writes telemetry into mutable `vehicleState`, and updates `VehicleAudio`.
  - `TireMarks` and `Particles` read `vehicleState` to emit fading skid quads and pooled instanced puffs.
  - `CameraRig` orbits on title screen, chases/orbits during play, clamps above terrain, applies speed/boost/impact shake, updates FOV, and executes on-demand `toDataURL('image/png')` when `perfState.captureRequested` is set.
- **Outside R3F (React & UI polling):**
  - **3 separate `requestAnimationFrame` loops** mutate DOM/SVG refs directly without triggering React re-renders: `HUD.tsx` (speedometer, arc, gear, fuel, bars, clock, temp, street name), `MiniMap.tsx` (map pan/zoom, arrow rotation, traffic/mission/police blips), and `App.tsx` (speed vignette & speed lines).
  - **1 `setInterval` (`180ms`)** in `App.tsx` polls `wantedRuntime` and `perfState.fps`.
  - **Discrete React updates** fire from `MissionSystem.subscribeMissionState()` (throttled to ~10 Hz during active countdowns).

---

## 2. How Roads, Terrain, Props, Shadows, Vehicles, and Traffic Are Generated

- **Terrain ([Biomes.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/Biomes.ts), [IndiaMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/IndiaMap.tsx)):**
  - Single `THREE.PlaneGeometry(1850, 1850, 224, 224)` (`50,625` vertices / `100,352` triangles).
  - Mainland India (`42` vertices) and Sri Lanka (`8` vertices) are hardcoded 2D polygons. `signedDistToIndia(x, z)` uses ray-casting parity + minimum segment distance warped with 2D FBM noise.
  - `getRawTerrainHeight` combines coastal falloff, ridged-noise Himalayan peaks (up to `~102m`), Western Ghats, Rajasthan directional dune sine waves, Northeast hills, flat Delhi/Punjab plateaus, and a carved Hooghly delta channel (`y = -4.6`).
  - `getTerrainHeight` flattens the India Gate plaza (`r < 60`) and blends non-bridge roadbeds smoothly down to `sample.y - 0.08`.
  - After `computeVertexNormals()`, vertex colors are baked per vertex from biome weights, height, slope, beaches, and snowline.
  - **Ocean:** Single `PlaneGeometry(7000, 7000, 96, 96)` (`18,432` triangles) with a custom GLSL shader reading a baked `256×256` RGBA coast-distance `DataTexture` for shallow turquoise tint, lapping foam, sky Fresnel reflection, and 4-wave analytic specular normals.

- **Roads ([RoadNetwork.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/RoadNetwork.ts), [IndiaMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/IndiaMap.tsx)):**
  - `9` segments in `ROAD_SEGMENTS`, generated from `CatmullRomCurve3` control points (plus a 48-sample circular `india_gate_roundabout`).
  - Elevation uses `getSmoothBaseHeight`, multi-pass moving-average smoothing (`26` passes, kernel `8` on `main_highway`), a ramp override near `BRIDGE_CENTER`, flat snaps for Delhi/Mumbai, and `stitchToMainHighway()` on 3 spur segments.
  - Samples are indexed into a 2D spatial hash grid (`CELL_SIZE = 24`) for `findNearestRoad()` and `getDrivableHeight()`.
  - Each segment builds one beveled ribbon `BufferGeometry` (`4` vertices per sample: left skirt, left top, right top, right skirt) textured with a procedural `512×512` `CanvasTexture` (sun-bleached dusty grey-beige asphalt, worn tire tracks, dusty shoulders, faded dashes). Marine Drive adds a separate west seawall promenade ribbon.

- **Props & Environment ([Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx), [RoadProps.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/RoadProps.tsx)):**
  - **7 handcrafted React-group landmarks:** India Gate (extruded arch + flame + uplight cones + reflecting pools), Kolkata steel-arch delta bridge, Mumbai Bandra–Worli Sea Link (non-drivable silhouette), Punjab Golden Temple Pavilion, Rajasthan Fort, Himalayan Pass Arch, Kanyakumari Lighthouse.
  - **Deterministic seeded `InstancedMesh` layers** (exact counts computed from current code):
    - `buildings`: **69** (Delhi grid, Mumbai skyline, towns, 7 distant white towers) with procedural `256×512` window color + emissive textures
    - `villaWalls` / `villaRoofs` / `villaFences`: **21** each (pastel suburban houses)
    - `boug`: **139** (pink/red bougainvillea dodecahedrons)
    - `parkedBodies` / `parkedCabins`: **8** each
    - `trunks`: **731**, `broadleaf`: **594**, `pineLower` / `pineUpper`: **137** each
    - `palmTrunks` / `palmFronds`: **294** each
    - `poles` / `bulbs` / `pools`: **75** each (ground pools use additive radial `CanvasTexture`)
    - `kmStones` (`kmBase` / `kmCap`): **45** each
    - `reflectors`: **174** (pulsing amber studs on mountain pass, Marine Drive, bridge)
  - **Individual React groups in `RoadProps.tsx`:** `7` overhead NH gantries (`CanvasTexture` signboards), `1` Toll Plaza arch, `9` chai stalls/dhabas with string bulbs.

- **Shadows & Lighting ([DayNightSky.tsx](file:///Users/atharavbalotra/gta/gta-india/src/engine/DayNightSky.tsx)):**
  - Default `11:00` (`day`) bright afternoon: `directionalLight` (`intensity ~2.95` day, `0.78` night) + `hemisphereLight` + `fogExp2` + `1` player headlight `spotLight` (zero point lights anywhere).
  - Shadow map: `2048×2048` on `high`, `1024×1024` on `medium`, disabled on `low`.
  - Orthographic shadow frustum: `left/right/top/bottom = ±110`, `near = 10`, `far = 440`, snapped to a `4`-unit grid around `vehicleState`.
  - **102 JSX `castShadow` attributes** and **47 `receiveShadow` attributes** across the scene, including terrain, buildings, villas, trees, palms, player SUV parts, and traffic parts.

- **Player Vehicle & Physics ([PlayerController.tsx](file:///Users/atharavbalotra/gta/gta-india/src/engine/PlayerController.tsx), [VehiclePhysics.ts](file:///Users/atharavbalotra/gta/gta-india/src/engine/VehiclePhysics.ts)):**
  - Procedural open-top white Thar-inspired 4x4 assembled from modular boxes/cylinders/tori (`43` `<mesh>` declarations in file, expanded to ~`70+` runtime meshes via wheel spokes, grille slots, roll-cage rails, fenders, seats, headlights, taillights, and exhausts).
  - `VehiclePhysics` maintains world velocity `(vx, vz)`, rotates `heading` first, then re-projects momentum onto the new `(fwd, right)` basis so rotational inertia creates real lateral drift slip. Includes 5-speed auto gearbox, boost fuel with hysteresis, 4-point slope sampling, and soft shoreline bounce.

- **Traffic & Police ([TrafficSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/TrafficSystem.ts), [TrafficVehicles.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/TrafficVehicles.tsx), [WantedSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/gameplay/WantedSystem.ts)):**
  - `38` AI vehicles spawned deterministically (`28` on `main_highway`, `3` on `india_gate_roundabout`, `3` on `delhi_boulevard`, `4` on `central_expressway`): `11` cars, `10` trucks, `11` auto-rickshaws, `6` bikes.
  - Travel in both directions with **Indian left-hand lane offset** (`left = (dirZ, -dirX)`). Simple ahead-cone braking against player and same-direction vehicles; horn (`H`) adds a temporary `yieldAmount` pushing slower traffic further left.
  - Police: up to `2` pursuing interceptor SUVs spawned `42m` behind the player at `1+` stars, steering directly toward the player's position + side offset.

---

## 3. Are Roads a Connected Graph or Separate Meshes?

**They are separate spline ribbons / separate meshes — NOT a connected road graph.**

- `ROAD_SEGMENTS` ([RoadNetwork.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/RoadNetwork.ts#L285-L377)) is a flat array of `9` independent `RoadSegmentDef` objects, each built into its own `BufferGeometry` ribbon `<mesh>` in [IndiaMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/IndiaMap.tsx#L294-L306).
- There are **no node/edge adjacency lists, no intersection geometry/patches, no lane-switching graph, and no traffic turn paths**.
- Each AI vehicle stays permanently locked to the single `roadId` string it spawned on; open segments wrap abruptly from end to start (`s = 8 ↔ totalLen - 8`).
- Measured exact endpoint seam checks:
  - `delhi_boulevard` start → `india_gate_roundabout`: `distXZ = 4.00m`, `dy = 0.00m`
  - `delhi_boulevard` end → `central_expressway`: `distXZ = 0.00m`, **`dy = -0.65m`** (vertical step!)
  - `delhi_north_spur` end → `main_highway`: `distXZ = 2.57m`, `dy = 0.00m`
  - `central_expressway` end → `main_highway`: `distXZ = 2.62m`, `dy = 0.00m`
  - `delhi_cross_west` start → `main_highway`: **`distXZ = 12.92m`**, `dy = -0.49m` (gap!)
  - `delhi_cross_east` end → `main_highway`: **`distXZ = 15.69m`**, `dy = -0.38m` (gap!)
  - `delhi_grid_mid` endpoints → nearest road: **`52.90m – 53.91m`** (isolated dead-end strip!)
  - `delhi_grid_south` endpoints → nearest road: **`58.01m`** (isolated dead-end strip!)

---

## 4. The 10 Worst Problems (Ranked by Impact)

1. **Virtually no world collision (drive straight through almost everything)**
   - **Files:** [TrafficSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/TrafficSystem.ts#L295-L305), [RoadProps.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/RoadProps.tsx#L261-L276), [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx), [WantedSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/gameplay/WantedSystem.ts#L140-L220)
   - **Cause:** Only `6` static circle colliders exist across the whole map (2 India Gate piers, lighthouse, Rajasthan fort, 2 toll pillars). All `69` buildings, `21` villas, `1,756` trees/palms, `139` bougainvillea, `8` parked cars, `75` streetlights, `7` gantry legs, `9` dhabas, and the Golden Temple Pavilion have zero collision. Police interceptors ignore buildings, trees, and traffic entirely.

2. **Disconnected road network with dead-end stubs and a vertical seam step**
   - **Files:** [RoadNetwork.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/RoadNetwork.ts#L285-L377)
   - **Cause:** No graph topology or junction blending. `delhi_grid_mid` and `delhi_grid_south` float disconnected `53–58m` from any north-south avenue; `delhi_cross_west`/`east` stop `13–16m` short of `main_highway`; `central_expressway` only calls `stitchToMainHighway()`, leaving a `0.65m` step where it meets `delhi_boulevard`. Traffic cannot navigate intersections.

3. **Un-chunked whole-world terrain & `InstancedMesh` bounding boxes defeat shadow/frustum culling**
   - **Files:** [IndiaMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/IndiaMap.tsx#L277-L284), [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx#L1030-L1360), [DayNightSky.tsx](file:///Users/atharavbalotra/gta/gta-india/src/engine/DayNightSky.tsx#L274-L290)
   - **Cause:** Terrain is one `100,352`-triangle mesh with `castShadow`, and every `InstancedMesh` spans the entire India map in a single mesh with `castShadow`. Three.js must submit whole-map instance buffers whenever any part of India intersects the camera/shadow frustum, while the shadow frustum only covers `±110m` around the car (causing distant shadows to cut off/pop every `4m` snap).

4. **Un-instanced AI traffic creates hundreds of individual meshes and shadow-pass draw calls**
   - **Files:** [TrafficVehicles.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/TrafficVehicles.tsx#L58-L375), [MissionMarkers.tsx](file:///Users/atharavbalotra/gta/gta-india/src/gameplay/MissionMarkers.tsx#L180-L280)
   - **Cause:** Each of the `38` AI vehicles mounts a separate React `<group>` of roughly `7–15` individual `<mesh>` objects (most with `castShadow`). Instead of instancing or merging geometry per vehicle type, Three.js issues separate draw calls and matrix updates per vehicle sub-part in both the color pass and shadow pass.

5. **Placeholder/defective visual geometry on villas, parked cars, palms, and Sea Link**
   - **Files:** [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx#L400-L476), [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx#L884-L930), [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx#L1230-L1325)
   - **Cause:** `villaFences` uses a **solid filled `boxGeometry`** (`w+3.4 × 1.5 × d+3.2`) rather than 4 perimeter walls, swallowing the base of each house. Villas have no windows, doors, or balconies (just a box + 4-sided cone roof). Parked cars (`8` total) are two stacked boxes with **zero wheels**. Coconut palm crowns are a single 6-sided `coneGeometry` rather than arched fronds. Only `21` villas spawn across the whole map because `isSuburbZone` + `i += 6` + `seed > 0.42` filters most out. Mumbai's `MumbaiSeaLink` bridge is decorative only (no road spline or drivable deck).

6. **Over-simplified traffic & collision physics (single-circle trucks, abrupt wrap teleports, no oncoming/cross checks)**
   - **Files:** [TrafficSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/TrafficSystem.ts#L145-L190), [TrafficSystem.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/TrafficSystem.ts#L340-L520)
   - **Cause:** Long trucks (`7.4m × 2.5m`) collide as a single `r = 2.55m` circle, creating phantom side hits and clipped noses/tails. Traffic ignores vehicles going opposite directions or crossing perpendicular roads, uses an `O(N²)` pairwise loop, and open-segment vehicles teleport abruptly from end to start (`s = 8 ↔ totalLen - 8`), risking sudden pops. `MiniMap.tsx` hardcodes `for (let i = 0; i < 38; i++)` so additional vehicles would silently be invisible on the radar.

7. **Synchronous main-thread world generation stall on initial load**
   - **Files:** [IndiaMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/IndiaMap.tsx#L144-L176), [Biomes.ts](file:///Users/atharavbalotra/gta/gta-india/src/world/Biomes.ts#L640-L698), [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx#L736-L970), [RoadProps.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/RoadProps.tsx#L120-L250)
   - **Cause:** On first React render, the main thread synchronously computes `50,625` terrain vertices, bakes a `256×256` SDF texture (`65,536 × 50` polygon segment tests ≈ `3.2M` checks), runs `4,200` vegetation scatter candidates calling `getTerrainHeight` + `signedDistToIndia`, and paints `14+` offscreen `CanvasTexture`s (zero Web Worker or caching).

8. **Dead/decorative HUD controls and unfinished survival loops**
   - **Files:** [HUD.tsx](file:///Users/atharavbalotra/gta/gta-india/src/ui/HUD.tsx#L150-L185), [MiniMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/ui/MiniMap.tsx#L170-L200), [PlayerController.tsx](file:///Users/atharavbalotra/gta/gta-india/src/engine/PlayerController.tsx#L350-L366), [RegionBanner.tsx](file:///Users/atharavbalotra/gta/gta-india/src/ui/RegionBanner.tsx), [package.json](file:///Users/atharavbalotra/gta/gta-india/package.json#L12)
   - **Cause:** Fuel (`fuelPct`) clamps at `18%` and integrity (`vehicleHealth`) clamps at `12%` with no petrol pump, repair mechanic, or consequence (only pressing `R` refills/repairs). In the bottom-center bar, Chai/Food, Fuel, Crew, and Rewards icons have no click handlers or systems. `MiniMap.tsx` is `hidden sm:flex`, disappearing completely on `<640px` phones. `RegionBanner.tsx` is dead code and `@react-three/drei` is an unused dependency.

9. **Monolithic components & duplicated world coordinates**
   - **Files:** [Landmarks.tsx](file:///Users/atharavbalotra/gta/gta-india/src/world/Landmarks.tsx) (`1,362` lines), [PlayerController.tsx](file:///Users/atharavbalotra/gta/gta-india/src/engine/PlayerController.tsx) (`858` lines), [App.tsx](file:///Users/atharavbalotra/gta/gta-india/src/App.tsx) (`768` lines)
   - **Cause:** Landmarks mixes textures, 7 monument builders, city towers, villas, foliage, parked cars, and streetlights in one file; `PlayerController` mixes SUV mesh assembly, input handling, audio lifecycle, gameplay stepping, and lighting; `App.tsx` mixes scene mounting, title/loader, missions, garage, and settings. Landmark coordinates (India Gate, Bridge, Fort, Lighthouse, Toll) are repeated across multiple modules rather than sourced from one config.

10. **Redundant `rAF` loops, per-impact `AudioBuffer` allocation, and zero automated tests/telemetry**
    - **Files:** [HUD.tsx](file:///Users/atharavbalotra/gta/gta-india/src/ui/HUD.tsx#L63-L108), [MiniMap.tsx](file:///Users/atharavbalotra/gta/gta-india/src/ui/MiniMap.tsx#L84-L165), [App.tsx](file:///Users/atharavbalotra/gta/gta-india/src/App.tsx#L171-L188), [VehicleAudio.ts](file:///Users/atharavbalotra/gta/gta-india/src/engine/VehicleAudio.ts#L228-L270), [package.json](file:///Users/atharavbalotra/gta/gta-india/package.json)
    - **Cause:** `HUD`, `MiniMap`, and `App` each register independent `requestAnimationFrame` loops outside R3F. `VehicleAudio.playCollisionThud()` creates a new `AudioBuffer` and noise node graph on every collision instead of reusing a prebuilt buffer, and `VehicleAudio` constructs before clicking `PLAY`. Vite warns that the `three` chunk (`718.82 kB` minified / `186.81 kB` gzip) exceeds `700 kB`. There are no unit tests, E2E checks, or lint scripts.

*(Note: `IndiaMap.tsx` and `DayNightSky.tsx` no longer allocate `new THREE.Color()` inside `useFrame`, and `tsc -b && npm run build` passes with zero errors.)*

---

## 5. Current FPS, Draw Calls, and Triangle Count

### Runtime Measurements (Live Browser)
- **Current FPS:** **`unknown`** (Chrome remote debugging was unavailable in this environment, so no live WebGL frame timings were collected.)
- **Actual draw calls per frame (post-frustum culling + shadow pass):** **`unknown`**
- **Actual rendered triangles per frame (post-frustum culling):** **`unknown`**
- **GPU frame time / VRAM / shader compile time:** **`unknown`**

### Exact Static Geometry Counts Verified from Source & Scripts
These are **total scene declarations in code**, NOT live culled per-frame render stats:
- Terrain (`224×224` plane): **`100,352` triangles** (`50,625` vertices)
- Ocean (`96×96` plane): **`18,432` triangles**
- Road ribbons (`9` segments) + Marine Drive promenade: **`6,564` triangles** (`1,074` road samples)
- JSX declarations across `src/`: **`175` `<mesh>` declarations** (before loops inside `TrafficVehicles`, `Landmarks`, `RoadProps`, `PlayerController`, `MissionMarkers` expand them), **`21` `<instancedMesh>` declarations**, **`102` `castShadow`**, **`47` `receiveShadow`**
- Exact populated instance counts:
  - `buildings`: `69`, `villaWalls`/`villaRoofs`/`villaFences`: `21` each, `boug`: `139`, `parkedBodies`/`parkedCabins`: `8` each
  - `trunks`: `731`, `broadleaf`: `594`, `pineLower`/`pineUpper`: `137` each, `palmTrunks`/`palmFronds`: `294` each
  - `poles`/`bulbs`/`pools`: `75` each, `kmStones` (`2` meshes): `45` each, `reflectors`: `174`
  - Particle pools: `120` smoke + `110` dust/snow/sparks (`2` instanced draw calls)
  - `TireMarks`: `900` quad capacity (`1,800` triangles, `1` draw call)
- Total expanded scene triangle count (all instances + all 38 traffic vehicles + SUV + landmarks + sky + props): **`unknown` exact sum** without running Three.js `gl.info.render` or walking the mounted `Scene` graph (due to procedural `ExtrudeGeometry` bevel curves and loop-expanded meshes).

### How to Measure Exact Runtime Values Yourself
1. **Quick console probe (exact draw calls & triangles from Three.js):**
   Temporarily add a tiny component inside `<Canvas>` in `src/App.tsx`:
   ```tsx
   function DebugStats() {
     const { gl } = useThree();
     useEffect(() => {
       const id = setInterval(() => {
         console.log('render:', gl.info.render, 'memory:', gl.info.memory);
       }, 1000);
       return () => clearInterval(id);
     }, [gl]);
     return null;
   }
   ```
   Read `gl.info.render.calls` (draw calls) and `gl.info.render.triangles` (triangles submitted in the last pass — note: `shadowMap` adds an extra render pass).
2. **Real FPS & frame pacing:**
   - Open `http://localhost:5173/` in Chrome → press `Cmd+Option+I` → **Performance** tab → **Record** for 5–10 seconds while driving on Delhi boulevard, Marine Drive, and the Himalayan pass.
   - Or enable Chrome DevTools **Rendering → Frame Rendering Stats** (HUD overlay showing live FPS and GPU rasterization).
   - Or press `K` in the running game to see the coarse `perfState.fps` counter (sampled every `1.2s` by `PerformanceGuard`).
3. **Inspect every single draw call & texture:**
   Install the **Spector.js** browser extension, click **Capture Frame** on `http://localhost:5173/`, and inspect every shadow-pass and main-pass draw call, bound texture, and shader.
