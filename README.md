# Sunlit Forest River — Three.js 0.187.0 WebGL2

An interactive, photorealistic 3D WebGL2 sunlit forest river built from the [`desert-oasis-threejs`](https://github.com/shifatmasud/desert-oasis-threejs) starter architecture.

## Highlights

- **Real-Data Botanical Trees & Understory**: Allometric Catmull-Rom spline trunks and multi-order arching boughs with Leonardo da Vinci area-conserving collars, 3D bark fissure & root buttress displacement, real Poly Haven CC0 PBR scans (`bark_willow`, `forest_leaves_02`, `mossy_rock`, `river_small_rocks`, `leaves_forest_ground`), serrated leaf canopies, sword ferns, broadleaf rosettes, wildflowers, and drifting autumn/forest leaves riding the river current.
- **Physically Based Woodland Water Optics & GPGPU Simulation**: 256×256 ping-pong GPGPU wave solver with idle-sleep governor, 512×512 Jacobian caustics, depth-validated 3D screen-space Snell refraction for submerged boulders & banks, tannic woodland Beer-Lambert depth absorption (warm olive-amber shallows to deep mossy umber), energy-conserving Schlick Fresnel full-scene reflections, soft translucent shoreline foam, and morning river-surface mist wisps.
- **Cinematic Post-FX & Procedural Web Audio**: Alpha-tested botanical shadows, diagonal golden volumetric crepuscular rays, live Sun Scrub synchronization across sky/water/fog/sun, depth SSAO, ACES Filmic tone mapping with 3-way cohesive Lift/Gamma/Gain grading, and a zero-asset procedural Web Audio river/canopy soundscape.
- **Mobile & Integrated GPU Budget**: 14 main draw calls, ~223k triangles, 23 shader programs, DPR capped at `1.2` with an adaptive DPR governor.

## Run Locally

Zero build step required—serve the folder with any static HTTP server:

```bash
npx serve .
```
