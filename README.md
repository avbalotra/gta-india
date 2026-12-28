# INDIA ROAM (`gta-india`)

A browser-based 3D open-world driving prototype built with **React**, **Three.js**, and **`@react-three/fiber`**, featuring procedural Indian city packs (Pune & Mumbai with OpenStreetMap road data), switchable characters, vehicles, on-foot interiors, highway infrastructure, day/night sky shaders, and procedural Web Audio engine synthesis.

**Live Demo:** [gta-india-phi.vercel.app](https://gta-india-phi.vercel.app/)

![INDIA ROAM Screenshot — Deccan Gymkhana, Pune](docs/screenshot.png)

## Highlights (From Source)

- **City Packs (`src/cities/`):** Pune (Deccan Gymkhana prototype) and Mumbai packs using OpenStreetMap road graphs (`© OpenStreetMap contributors, ODbL`), plus a Kashmir rally zone (`src/world/KashmirRallyZone.tsx`).
- **Vehicles & Physics (`src/engine/`):** Procedural 4x4 & Indian road vehicles, 5-speed gearbox arcade-sim handling, drift slip, headlights, Web Audio procedural engine/horn synthesizer.
- **World & Gameplay (`src/world/`, `src/gameplay/`, `src/characters/`):** Switchable characters, character wheel, on-foot interiors, traffic system, road graph pathfinder, story/missions, wanted system, photo mode, minimap, and mobile touch controls.
- **Tech Stack:** React 19, TypeScript 5.9, Vite 7, Three.js 0.182, `@react-three/fiber` 9, Tailwind CSS 4, `lucide-react`.

## Controls (Visible In-App)

- **Play / Travel:** Click **PLAY** to start or **TRAVEL** (press `T`) to switch between city packs.
- **HUD Toggle:** Press `U` to hide/show the HUD.
- **Touch Devices:** On-screen controls via `MobileControls`.

## How to Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## My Role

- **Solo project** — designed, built, and deployed by [Atharav Balotra](https://github.com/avbalotra).

## Suggested Next Steps

- **License:** No `LICENSE` file is currently included — add a license (e.g., MIT) before inviting forks/contributions.
- **Automated Tests & Linting:** `package.json` currently defines `dev`, `build`, and `preview` only — adding unit tests for pure TypeScript modules (`VehiclePhysics.ts`, `RoadPathfinder.ts`, `MissionSystem.ts`) plus a lint/typecheck CI workflow is recommended.
- **Map Data Attribution:** Preserve the `© OpenStreetMap contributors (ODbL)` attribution when redistributing or modifying OSM-derived road graph files.
