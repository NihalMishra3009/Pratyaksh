---
name: jnpt-photorealistic-3d
description: Strict 3D photorealism, coordinate alignment, instancing, and physics standards for the PORTSYNC v2.4 JNPT (Jawaharlal Nehru Port Trust, Nhava Sheva) Digital Twin.
---

# JNPT Photorealistic 3D Engineering Rules

1. **Zero Cartoon/Plastic Surfaces:**
   - Every major structure MUST use `MeshStandardMaterial` or `MeshPhysicalMaterial` backed by cached procedural high-res (`512x512` / `1024x1024`) `CanvasTexture` diffuse + `bumpMap` + `roughnessMap` from `src/utils/pbrTextures.ts`.
   - Use proper `anisotropy = 8`, `THREE.SRGBColorSpace` on diffuse/albedo maps, and linear color space on bump/roughness maps.

2. **Indian Coastal Daylight Photorealism:**
   - Bright clear coastal daylight sky: `<Sky sunPosition={[120, 85, 60]} turbidity={4.2} rayleigh={1.1} />`.
   - Warm-white directional sunlight: `intensity={2.6}`, `castShadow`, `shadow-mapSize={[4096, 4096]}`, tight shadow camera frustum covering the port, `shadow-bias={-0.0003}`, `shadow-normalBias={0.04}`.
   - Hemisphere sky/ground bounce: `#CFE6FF` / `#7C7466`, `intensity={0.75}`.
   - Environment reflections: `<Environment preset="city" environmentIntensity={0.65} />`.
   - Soft coastal horizon fog (`#C5DCF0`) and `ACESFilmicToneMapping` (`toneMappingExposure: 1.05`).

3. **True Industrial Proportions & 60 FPS Instancing:**
   - Render 420–550 yard containers with `THREE.InstancedMesh` (micro-gaps of `0.06` units between stacks, corrugated steel ribs `bumpScale={0.06}`).
   - Ships must use sleek Bezier-curved `ExtrudeGeometry` flared hulls (~5.5:1 length-to-beam ratio)—never rectangular blocks.

4. **Zero Vanishing Container Physics:**
   - Every lifted container stays physically mounted from Ship Stack → Yellow-Black Spreader → Waiting White ITV Truck Trailer → Yard Block / CFS Warehouse / Rail Car.
   - No container may ever disappear mid-air or teleport between stages.

5. **Exact Text Spelling & Branding:**
   - Always spell **`Jawaharlal Nehru Port Trust`** and **`JNPT`** cleanly and accurately on all canvas textures.
   - Match JNPT Royal/Cobalt Blue (`#15549A`) for STS/RTG/RMG cranes, yellow-and-black safety curbs (`#F4B400` / `#1A1D21`), and white Indian ITV tractors (`#317`, `AGV-014`, `AGV-012`) with yellow-black chevron hazard bumpers.

6. **Coordinate-Locked 7-Zone Layout (Z: -180 to +120, X: -180 to +130):**
   - Zone 1 (`X < -30`): Arabian Sea custom GLSL ocean + anchored ships + distant horizon & harbor bridge.
   - Zone 2 (`X = -46` to `-26`): Quayside concrete wharf (`X = -30` seawall) + 3 MSC-style container vessels.
   - Zone 3 (`X = -27` to `-15`): Twin recessed STS rails + 6 JNPT Royal Blue STS cranes (`STS-01`..`STS-06`).
   - Zone 4 (`X = -25` to `-8`): Quayside ITV corridor, double-yellow lane lines, jersey barriers, floodlights, port workers, ITV trucks, cyan dispatch splines.
   - Zone 5 (`X = -6` to `+36`): 450+ instanced containers across Blocks A–D + 6–8 JNPT Blue RTG cranes.
   - Zone 6 (`X = +40` to `+58` & Foreground `Z = +45` to `+115`): JNPT Admin Building, curved palm-lined roads, entry toll gatehouse, overpass, blue overhead highway gantry signboard, CFS Warehouses.
   - Zone 7 (`X = +62` to `+125`): Multi-track rail freight terminal, Indian diesel freight train, 2–3 JNPT Blue RMGs, perimeter highway, far upper-right white tank farm.
