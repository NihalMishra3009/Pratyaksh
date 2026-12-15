PORTSYNC v2.4 — Optional 3D GLB Asset Drop-In Directory
========================================================

Place any of the following binary glTF (.glb) models into this folder
(`public/assets/models/`), then reload the page to swap them in automatically.
SmartGLBModel auto-scales each mesh to its exact real-world port dimensions
and snaps its lowest vertex flush to y = 0.

Expected filenames:
- ship_big.glb      (Mother container vessel — scaled to ~12.5 x 16 x 68 units)
- ship_small.glb    (Feeder/coastal vessel — scaled to ~8.0 x 11 x 34 units)
- sts_crane.glb     (Ship-to-Shore gantry crane — scaled to ~42 x 39 x 13 units)
- rtg_crane.glb     (Rubber-Tyred Gantry crane — scaled to ~8.5 x 12.5 x 4.5 units)
- itv_truck.glb     (Terminal tractor + chassis — scaled to ~2.2 x 3.2 x 10.5 units)
- locomotive.glb    (Freight locomotive — scaled to ~2.4 x 3.2 x 10.5 units)

If a file is absent, PORTSYNC v2.4 seamlessly renders its high-detail procedural fallback.
