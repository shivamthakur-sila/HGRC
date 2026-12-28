# Future goal: realistic graphics

> **Status: partly built on 2026-12-28 by the visual overhaul (D-009); the rest is still `[PROPOSED]`, a future goal.** `[OWNER]`: "add more realistic graphics later than the current skeletal simulation. Treat this as a future goal, not something already built."
> **2026-12-23:** the prerequisite G0 (renderer separate from the simulation) is built, and the new app has a basic, low-poly three.js view with quality levels (part of G1). **Realism (G2 onwards) has not started.** See [../current/rendering-and-audio.md](../current/rendering-and-audio.md); the classic look is in [../classic/rendering-and-audio.md](../classic/rendering-and-audio.md).
> **2026-12-28: partly built by the visual overhaul (D-009).** The parts now built:
> - CC0 photo materials and an HDR sky photo for light (Day or Sunset);
> - physically based materials, tone mapping, bloom, FXAA or SMAA, and a speed effect;
> - three original code-built car styles;
> - skid marks and sparks on High;
> - Auto quality.
>
> Not built: detailed or glTF models, level of detail, compressed textures, streaming and WebXR. See section 7 of [../current/rendering-and-audio.md](../current/rendering-and-audio.md#7-compared-with-the-realistic-graphics-plan) for item by item.

## 1. Starting point (current, for contrast)
| Aspect | Today `[CODE]` / `[RUNTIME]` |
|---|---|
| Technology | Canvas 2D with a hand-written perspective projection ([camera.js](../../classic/camera.js)) |
| Scene | Translucent building boxes, blue wall strips along the route, one modelled car, grey shadows for opponents |
| Missing | Road surface, lane markings, trees and markings in 3D, textures, lighting, shadows, depth sorting, opponent models, sky beyond a CSS gradient |
| Coupling | Rendering reads globals and `world.bestCar` directly; no separate renderer layer |

Screenshot: [2026-12-22_race_keyboard.png](../screenshots/2026-12-22_race_keyboard.png).

## 2. Goals (proposed)
1. A believable 3D scene: textured roads with markings, sidewalks, buildings with facades and roofs, trees, sky and lighting with shadows, and **every car fully modelled**.
2. **Quality levels** (Low, Medium, High) chosen automatically, with the current Canvas 2D look kept as the "Low / fallback" level.
3. **The renderer must never change the simulation.** The same inputs give the same race at every quality level.
4. Stay within the performance budget **with hand tracking running** (§6).
5. Every asset's source and licence recorded in [../provenance.md](../provenance.md).

## 3. Approach
### G0: separate the renderer (in Phase 0, small, a prerequisite)
- The simulation produces a read-only **snapshot** each frame: car poses, steering angle, wheel spin, lights, pickups.
- Renderers only read snapshots. Wrap the current `Camera` plus `World.draw` as the first renderer, so nothing looks different.
- Decide the world units: about 10 units per metre, per the OpenStreetMap import ([osm.js:16](../../classic/world/js/math/osm.js#L16)) `[INFERRED]`. Use real-world metres for 3D.

### G1: a 3D scene built from existing map data (after Phase 3)
- **Engine options** (licences to verify at decision time):

| Engine | Licence (as far as I know) | Notes |
|---|---|---|
| three.js | MIT | Lightweight, huge ecosystem, flexible; more do-it-yourself |
| Babylon.js | Apache-2.0 | Batteries included: physically based materials, WebXR helpers, tooling |
| PlayCanvas engine | MIT | Editor-centred workflow (the hosted editor is optional) |

- **Building geometry from map data:**
  - Roads: from the road shapes and borders, as meshes with UV-mapped asphalt and lane markings.
  - Junctions: from the road-shape merge.
  - Buildings: from footprints, with the existing gable-roof logic in 3D ([building.js](../../classic/world/js/items/building.js)).
  - Trees: repeated (instanced) models.
- **Cars:** glTF 2.0 models with wheel pivots driven by the snapshot (steering angle, spin), plus one tint per car.
- **Lighting:** sun light with shadow maps, a sky or HDR environment map, fog that matches the current distance fade.

### G2: realism and art direction
- Physically based materials, tone mapping, anti-aliasing, optional bloom; particles (dust, sparks on wall contact, skid marks).
- **Art direction is an open question (Q-13):** photorealistic vs stylised "neon light" (a nod to Light Wars) vs clean low-poly. Each changes the asset budget a lot.

### G3: performance and delivery
- Frustum culling, level of detail, repeated (instanced) objects, compressed textures (KTX2 / Basis), streaming of large OpenStreetMap maps.
- Quality chosen automatically from GPU tier and measured frame time, with a manual override.

### G4: AR integration (only if AR option B is chosen)
- The same 3D scene rendered through WebXR AR, with the track placed on a real surface.

## 4. Assets
- Possible sources: commissioned models, or CC0 libraries such as Poly Haven or Kenney. **Licence to be checked for every single asset.**
- Pipeline: glTF 2.0 (`.glb`), compressed textures, an attribution entry per asset in [../provenance.md](../provenance.md).
- No assets from Light Wars AR or any other existing game.

## 5. Test criteria (proposed)
| Criterion | Target |
|---|---|
| Frame rate, desktop High level, hand tracking on | 60 fps or more (95th-percentile frame time ≤ 20 ms) |
| Frame rate, mid-range phone Low/Medium level, tracking on | 30 fps or more |
| Renderer doesn't affect the race | A scripted race gives identical results at every quality level |
| Load time, largest curated map, mid-range phone | 5 s or less to first frame |
| Memory | Within the device's budget; no growth over a 30-minute session |
| Visual regressions | Screenshot comparison per map and quality level in CI (headless capture, as used on 2026-12-22) |

## 6. Risks
| Risk | Mitigation |
|---|---|
| GPU contention between the hand tracker and the 3D renderer | Budget measured in Phase 1; lower the level automatically; run tracking at a lower resolution |
| Phone performance and download size | Quality levels, compressed textures, streaming, Canvas 2D fallback |
| Scope creep and asset cost | Agree the art direction first (Q-13); ship G1 before G2 |
| Licensing of assets | Provenance table, CC0 or commissioned assets only |
| Motion sickness in 3D or AR | A steady camera option, field-of-view setting, no forced camera shake |

## 7. Open questions
- Q-13: art direction.
- Q-14: target devices and the minimum GPU.
- Q-15: engine choice. Decide after G0, with a short trial comparing two engines on the same map.
- Q-02: AR scope, which affects whether G4 exists.
