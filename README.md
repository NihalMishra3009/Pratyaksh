# PRATYAKSH AI/ML — JNPA Port Digital Twin

> Real-time interactive 3D Digital Twin of **Jawaharlal Nehru Port Authority (JNPA)** (`18.95°N, 72.95°E`), combining a physically unified road & rail graph, container-conserving logistics ledger, handshake-driven vessel/crane/train/tanker orchestration, subsurface petroleum pipeline X-Ray inspection, and seasonal Indian monsoon simulation in the browser.

---

## Screenshots

### 1. Day Operations — Full Port Overview (`3D Aerial`)
![PRATYAKSH Day Aerial Overview](docs/screenshots/overview-day.png)
*Complete JNPA harbour layout spanning offshore berths (`NSIGT`, `NSICT`, `NSFT`, `GTI`, `BPCL`, `BMCT`), Open Container Yard (`BLOCK-A`–`D`), 5 solar-panel warehouses (`WH-01`–`WH-05`), 5-track ICD Rail Terminal, Zone 3 Tank Farm, Zone 5 SEZ, and Zone 2 Konkan hillscape with live telemetry HUD.*

### 2. Divided Port Arterial, 5 Warehouses, Open Yard & 5-Track ICD Rail Corridor
![Open Yard, 5 Warehouses and ICD Rail](docs/screenshots/yard-warehouses.png)
*Tangent-filleted road network derived from a single `roadGraph.ts` topology driving both asphalt/curbs (`RoadGraphMesh.tsx`) and ITV truck routing, alongside active X-ray warehouses, 5 RMG rail gantries (`TRAIN-01`–`TRAIN-05`), and Zone 3 Tank Farm.*

### 3. Night Mode — Emissive Window Glow, Streetlights & Apron Floodlights
![Night Operations View](docs/screenshots/night-operations.png)
*Automated Night / low-visibility lighting across Admin HQ, Entry Toll Gateway booths, JNPA Township apartments & quarters, Zone 3 Control & PESO Office, Zone 5 Customs Office, VTS Station, quay high-masts, road luminaires, and aviation obstruction beacons with selective mipmap bloom.*

### 4. Seasonal Weather Simulation — SW Monsoon & Wet Tarmac Reflection
![SW Monsoon Weather Mode](docs/screenshots/monsoon-weather.png)
*6-preset India / JNPA seasonal weather engine (`weatherConfig.ts` + `WeatherEffects3D.tsx`) with instanced rain streaks, dynamic storm visibility fog, crane/vessel weather impacts, and wet road surface response.*

---

## Architecture Overview

PRATYAKSH separates **deterministic mutable simulation**, **zero-allocation Three.js frame updates**, **procedural GPU geometry/shaders**, and **throttled React HUD state** so complex multi-modal terminal operations run smoothly in real time.

```mermaid
flowchart TB
  subgraph SIM["Simulation Core (Mutable Single Source of Truth)"]
    RG["roadGraph.ts\nTangent-Arc Road Topology"]
    BMCT["bmctLayout.ts & railClearance.ts\nGeometric Clearance Guards"]
    CL["containerLedger.ts\nContainer State Conservation"]
    HS["handshakeState.ts\nVessel / Crane / Train Sync"]
    TC["truckController.ts & yardBalancer.ts\nITV Routing & Stack Rebalance"]
    TF["tankFarmSim.ts\nZone 3 Tanks, Pumps, ESD & Tankers"]
    WX["weatherConfig.ts\n6 Seasonal JNPA Weather Presets"]
  end

  subgraph STORE["State & Throttled Telemetry"]
    ZS["usePortStore.ts (Zustand)"]
    SY["step3Sync.ts & perfMonitor.ts\nImperative Frame Buffers"]
  end

  subgraph THREE["Three.js / R3F Scene (PortScene3D.tsx)"]
    BASE["JnpaBaseMap & JnpaWaterPlane\nCoastline, Piers, Hills & Arabian Sea"]
    ROAD["RoadGraphMesh & UndergroundPipeXRay\nRibbon Roads & Subsurface Pipelines"]
    STEP2["Step 2 Static & Semi-Dynamic Layers\nYard/RTGs, Warehouses, Rail, Tank Farm, Zone 5, Nature"]
    STEP3["Step 3 Active Agents (InstancedMesh)\nShips, 13 STS Cranes, 44 ITVs, Bikes, 5 Trains"]
    SHD["windShader.ts & xrayShader.ts\nHorizontal Foliage Sway & Blue X-Ray Cutaway"]
  end

  subgraph HUD["Command HUD & Inspectors (App.tsx)"]
    DOCKS["TopCommandBar, Left/Right/Bottom Floating Docks"]
    INSP["EntityInspectorCard\nShip / Crane / Truck / Tanker / Tank / X-Ray Controls"]
    MOD["IndiaMapOverlay, CompareModal, LandUseLegendOverlay"]
  end

  RG --> ROAD
  RG --> TC
  RG --> TF
  BMCT --> RG
  BMCT --> CL
  CL --> STEP2
  CL --> STEP3
  HS <--> STEP3
  TC <--> STEP3
  TF --> STEP2
  WX --> THREE
  SIM --> SY --> ZS --> HUD
  THREE --> INSP
```

### Core Architectural Layers

1. **Unified Simulation Core (`src/simulation/`)**
   - **Single-Source Road Graph (`roadGraph.ts`, `obstacleRegistry.ts`)**: Defines typed `RoadNode`, `RoadEdge`, `RoadJunction`, and `BayAnchor` primitives with circular tangent-arc fillets (`buildTangentArcPath` / `sampleRoutePose`). Both the rendered pavement meshes and vehicle navigation sample the exact same curves.
   - **Container Conservation Ledger (`containerLedger.ts`)**: Tracks individual containers by ISO ID across ships (`ON_SHIP`), cranes/spreaders, ITVs (`ON_TRUCK`), Open Yard & BMCT (`IN_YARD`), warehouses (`IN_WAREHOUSE`), and 16-wagon ICD rakes (`ON_TRAIN`).
   - **Handshake & Fleet Orchestration (`handshakeState.ts`, `truckController.ts`, `yardBalancer.ts`)**: Synchronizes 13 STS quay cranes (`Step3StsCranes.tsx`), vessels (`Step3Ships.tsx`), 5 multi-track ICD trains (`Step3FreightTrain.tsx`), 44 ITV trucks (`Step3FleetAndSplines.tsx`), and reach stackers without blind timers.
   - **Zone 3 Liquid Bulk & Tanker Loop (`tankFarmSim.ts`, `railClearance.ts`)**: Enforces 8-point rim containment behind the 5-track railway envelope, simulates 12 tanks (`W-01`–`W-04`, `T-01`–`T-06`, `S-01`–`S-02`), booster & fire-water pumps, `ESD-1` shutdowns, deluge testing, BPCL coastal custody metering, and 4 independent multi-livery tanker lorries (`TL-01`–`TL-04`) with operator hold/task dispatch.

2. **Batched 3D Rendering & Custom Shaders (`src/components/three/`, `src/utils/`)**
   - **Geometry Batching & Instancing**: Static infrastructure uses `buildMergedGeometry` (`geoHelpers.ts`) while repeating containers, RTG cranes, reach stackers, ITVs, train wagons, and Konkan coastal vegetation render through `THREE.InstancedMesh` with disabled raycasting (`NO_OP_RAYCAST`) on decorative meshes.
   - **Procedural PBR Assets (`pbrTextures.ts`)**: Generates canvas-backed container branding decals, weathered tarmac & safety curb textures, API-650 tank shells, facility fascia signage, and residential facades in memory without external texture fetches.
   - **GPU Shaders (`windShader.ts`, `xrayShader.ts`)**:
     - `attachWindSwayShader`: Horizontal-only `XZ` vertex sway pinned at the trunk base (`h * h`) using static `instanceMatrix` world coordinates so foliage sways in wind without vertical floating.
     - `attachCorridorXRayShader`: Selectively turns covering ground, road, and rail corridor shaders translucent blue when inspecting Zone 3 ↔ BPCL subsurface petroleum pipelines (`UndergroundPipeXRay.tsx`).

3. **Zero-Allocation Frame Sync & State (`src/store/usePortStore.ts`, `src/components/three/step3/step3Sync.ts`)**
   - `useFrame` loops mutate typed buffers cleanly and publish throttled HUD snapshots to Zustand (`usePortStore`) to avoid per-frame React re-renders.
   - `PortScene3D.tsx` orchestrates directional sunlit/moonlit shadows, procedural single-pass `<Environment>` IBL, `PerformanceMonitor` DPR scaling, selective post-processing `<Bloom>` in Night/Storm modes, and camera preset damping.

4. **Command HUD & Inspectors (`src/components/hud/`, `src/App.tsx`)**
   - Interactive entity selection for berths, vessels, cranes, trucks, containers, warehouses, Zone 1–8 land-use zones, tanks, road tankers, and subsurface pipeline products.
   - Simulation controls (`Pause`, `0.5×–4×` speed), What-If sandboxes (`Vessel Surge`, `STS-04 Maintenance`, `Rail Priority`), camera presets, Day/Night switch, 6-preset seasonal weather picker, JNPA locator map, and Manual vs. AI comparison modal.

---

## Project Structure

```text
Pratyaksh/
├── docs/screenshots/              # Captured live Digital Twin screenshots
├── public/                        # Static web assets
├── src/
│   ├── App.tsx                    # Root viewport combining 3D Canvas & Command HUD
│   ├── components/
│   │   ├── hud/                   # Docks, EntityInspectorCard, Overlays, CompareModal
│   │   └── three/
│   │       ├── PortScene3D.tsx    # R3F Canvas, Sky/Env IBL, Lights, Bloom, Layers
│   │       ├── RoadGraphMesh.tsx  # Single-source road/curb/lane ribbon builder
│   │       ├── UndergroundPipeXRay.tsx
│   │       ├── WeatherEffects3D.tsx
│   │       ├── base/              # JnpaBaseMap, JnpaWaterPlane, jnpaBaseSections
│   │       ├── step2/             # Yard/RTGs, Warehouses, Rail, Tank Farm, Zone 5, Nature
│   │       └── step3/             # Ships, STS Cranes, ITV Fleet, Bikes, Freight Trains
│   ├── simulation/                # roadGraph, containerLedger, tankFarmSim, weatherConfig, etc.
│   ├── store/usePortStore.ts      # Zustand global store & throttled metrics sync
│   └── utils/                     # pbrTextures, geoHelpers, windShader, xrayShader, perfMonitor
├── package.json
└── vite.config.ts
```

---

## Tech Stack

- **Frontend & UI**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Zustand
- **3D Engine & Post-Processing**: Three.js, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`
- **Build & Tooling**: Vite 8, TypeScript compiler (`tsc -b`), Oxlint

---

## Local Development

### Prerequisites
- Node.js 20+ and npm

### Install & Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Production Build & Lint

```bash
npm run build
npm run lint
```
