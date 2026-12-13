// Adapted for Noisemaker effects from gokayfem/shader-skills skills/shader-art-coding/references/subject-routing.md
// at c6b9cbd0deab5a3ccc1bdc62285e6c07d9669e60 (MIT, Copyright (c) 2026 gokayfem).
// Also adapted from example-selection.md, research-studies.md and world-rendering.md in the same directory.
// GLSL Studies by Gökay Aydoğan (gokayfem/glsl-studies) supplies additional examples.
// See ../license.ts for the MIT notices and ../provenance.json for source paths and revisions.

export const SUBJECT_ROUTING = `# Subject Routing

Start here when the request names a subject ("a jellyfish", "a snowy mountain", "a neon logo"). Each row gives the
rendering model, the shader-craft library functions that do the heavy lifting, the starting structure, and the
reference section with the formulas. The formula references use geometry-first names; this table maps them to
subjects.

Shorthand: "couples-sdf 17" is section 17 of \`shader-craft-formula-code-couples-sdf\`; "couples-terrain" and
"couples-materials" name \`shader-craft-formula-code-couples-terrain\` and \`-materials\`; "cookbook" is
\`shader-craft-formula-cookbook\`; "sdf-library-guide", "rendering-pipeline" and "library-index" name the
\`shader-craft-sdf-library-guide\`, \`shader-craft-rendering-pipeline\` and \`shader-craft-library-*\` references.
Use \`shader-craft-example-selection\` for GLSL Studies sources and offline assembly. See
\`shader-craft-research-studies\` for optical paths, splats and simulations, and \`shader-craft-world-rendering\`
for underwater scenes and light transport. The table names starting structures. Check the paired examples
and library installed in the target before calling a helper.

## Contents

- Choosing a rendering model
- Characters and creatures
- Plants and nature objects
- Landscapes, sky and weather
- Built and manufactured things
- Materials and surfaces
- 2D graphics and motion design
- Formal names to subjects

## Choosing a rendering model

| The image is... | Model | Starting structure |
|---|---|---|
| flat graphic, poster, icon, logo, UI, pattern | 2D distance fields + \`fillAA\` | 2D SDF poster, pattern swatches |
| sculpted 3D objects, characters, still lifes | SDF raymarching | raymarched SDF scene |
| landscape, terrain | heightfield march (scaled bound) | terrain |
| sea, ocean, lake surface | heightfield trace in a wave slab + Fresnel reflection | ocean |
| clouds, smoke, fog volumes, nebulae, fire | volume integration | volumetric clouds |
| texture, material swatch, wallpaper | 2D procedural pattern | pattern swatches |
| comparing noise families / learning noise | 2D scalar-field board | noise progression; \`shader-craft-noise-use-cases\` |
| game heightmap, biome map, designed river | 2D height + separate masks | noise terrain map; \`hybridTerrainHeight\`; \`shader-craft-noise-use-cases\` |
| city, skyscraper, procedural building facade | SDF massing + filtered material fields | procedural city; \`shader-craft-procedural-buildings\`; \`buildingProfile\`, \`facadeWindowMask\` |
| alpine valley, snow/rock biome, production terrain | designed heightfield + material masks | alpine valley; \`shader-craft-terrain-production\` |
| clear coast, lagoon, shallow refractive water | water/land heightfields + secondary rays | coastal water; \`shader-craft-water-quality\`; \`waterWaveD\`, \`fresnelDielectric\`, \`beerTransmittance\` |

A filter over the chain input (\`inputTex\`) uses the same models: a 2D mask or field that distorts, recolors or
composites the input instead of drawing a background.

## Characters and creatures

| Subject | Build with | Formulas |
|---|---|---|
| head, body, torso | \`sdEllipsoid\` masses joined with \`smin\`; \`sdRoundCone\` for neck and snout | couples-sdf 17 (bilobed carrier), cookbook "Bilateral Organic SDF Composition" |
| eye sockets, nostrils, mouth corners | \`sdDeathStar\` or \`smoothSubtract\` of an ellipsoid | couples-sdf 18 (paired concavity) |
| eyes | \`sdSphere\` + analytic \`iSphere\` for glossy cornea; iris from \`voronoi\` / radial \`cubicPulse\` | couples-materials 18 (radial ring field) |
| eyelids, lips, eyebrows | \`sdCappedTorus\`, \`sdArc\` (2D), \`sdCutHollowSphere\` shells | couples-sdf 19 (aperture curve), 22 (clipped shell) |
| limbs, fingers, tails, tentacles | \`sdRoundCone\`, \`sdCapsule\`, 3D \`sdQuadraticBezier\` tubes | sdf-library-guide "Booleans and smooth blends" |
| hair, fur, whiskers | 3D \`sdQuadraticBezier\` strands, \`curlNoise\` for flow, anisotropic highlights | couples-sdf 21 (strand perturbation) |
| skin | \`wrapDiffuse\`, \`translucency\` + \`sdfThickness\`, red-tinted terminator | rendering-pipeline "Lighting" |
| cloth, knit | \`fabricDisplace\`-style micro displacement (stepScale 0.7) | couples-sdf 23 |
| jellyfish, ghosts, glass creatures | \`sdCutHollowSphere\`, \`opOnion\`, \`translucency\`, additive glow | couples-sdf 22 |

## Plants and nature objects

| Subject | Build with | Formulas |
|---|---|---|
| flower, petals | \`domPolar\` + \`sdUnevenCapsule\` / \`sdVesica\`; neighbor-checked for varied petals | sdf-library-guide "Repetition" |
| leaves | \`sdVesica\` (2D) extruded with \`opExtrude\`, veins from \`voronoiBorder\` | couples-materials 12 |
| trees (stylized) | \`sdCone\` tiers + \`sdCylinder\` trunk; forests with neighbor-checked repetition | couples-sdf 24-25 |
| grass, foliage clumps | density fields placed on a grid with suitability masks | couples-terrain 19-21 |
| rocks, pebbles | \`sdRoundBox\` / \`sdEllipsoid\` + \`fbm\` displacement, \`voronoi\` facets | sdf-library-guide "Deformation" |
| coral, sponge, bone | \`sdGyroid\` intersected with a bounding shape | library-index (sdGyroid) |
| shells, horns | \`sdCappedTorus\`, \`domTwist\` (divide by L), \`opOnion\` | sdf-library-guide "Deformation" |
| fruit | spheres and ellipsoids, \`smoothSubtract\` dimples, \`voronoi\` skin pores | couples-sdf 9 |

## Landscapes, sky and weather

| Subject | Build with | Formulas |
|---|---|---|
| mountains | \`erodedFbm\` height, \`ridgedFbm\` crests, slope/altitude masks | couples-terrain 1-12, terrain structure |
| snow | upward-facing accumulation mask (\`n.y\`) + altitude + noise breakup | couples-terrain 22 |
| desert dunes | \`ridgedFbm\` along one axis + \`warpedFbm\`, low sun | couples-terrain 23 (layered ridge) |
| ocean, lakes | ocean structure: dispersive exp-sine waves with analytic slope and curvature, \`fresnelSchlick\` sky reflection, GGX glint with distance roughness, curvature foam; calm lakes: \`iPlane\` + \`simplexNoiseD\` ripples | rendering-pipeline "Lighting" |
| sky, sunset | \`atmosphereSky\` (physical) or \`simpleSky\`; \`sunDisk\` | rendering-pipeline "Sky, fog and aerial perspective" |
| clouds | volumetric clouds structure: coverage fBm, \`beerPowder\`, \`phaseDualHG\`, \`volumeStep\` | rendering-pipeline "Volumes" |
| fog, mist, haze | \`distanceFog\`, \`heightFog\`, aerial perspective with horizon-clamped sky | couples-terrain 13-14 |
| night sky, stars | per-cell \`hash32\` stars, \`blackbody\` colors, twinkle with \`sin(TAU * k * time + phase)\` (integer k, per-star phase) | 2D SDF poster |
| fire, lava, embers | \`turbulence\`, \`warpedFbm\` / \`curlNoise\` (2D or 3D), \`simplexNoiseD\` with its rotation animated by \`TAU * k * time\` for churning flow, \`blackbody(1200-1800 K)\`, additive glow, AgX | rendering-pipeline "Volumes" |
| rain, snowfall | repeated streaks with \`domRepeat\` + per-cell \`hash12\` phase, falling a whole number of cells per loop | sdf-library-guide "Repetition" |

## Built and manufactured things

| Subject | Build with | Formulas |
|---|---|---|
| buildings, rooms | \`sdBox\` / \`sdRoundBox\`, \`opSubtract\` windows with \`domRepeatLimited\` | sdf-library-guide "Repetition" |
| brick or stone tower | radial row-cell space, staggered rows, interstitial mortar shell | couples-sdf 13-16, cookbook "Cylindrical Modular Cell Lattice" |
| machinery, sci-fi panels | \`opChamferUnion\`, \`opEngrave\` panel lines, \`sdBoxFrame\` | library-index (operators) |
| stairs, terraces, ziggurats | \`opStairsUnion\` | library-index (operators) |
| columns, pillars | \`sdCylinder\` + \`domPolar\` flutes, \`domRepeatLimited\` colonnades | sdf-library-guide "Repetition" |
| vases, bottles, chess pieces | 2D profile + \`opRevolve\` | sdf-library-guide "From 2D to 3D" |
| chains, rings, jewelry | \`sdLink\`, \`sdTorus\`, metal \`shadePBR(metal = 1)\` | rendering-pipeline "Color and materials" |
| text-like logos, badges | 2D SDFs + \`opExtrude\`, \`sdStar\`, \`sdRegularPolygon\` | sdf-library-guide "From 2D to 3D" |
| glass objects | analytic \`iSphere\`/\`iBox\` + \`fresnelSchlick\` + refracted sky | rendering-pipeline "Lighting" |

## Materials and surfaces

| Subject | Build with | Formulas |
|---|---|---|
| marble, agate | \`warpedFbm\` (color from q and r) | pattern swatches |
| wood | rings: \`fract(radius * k + fbm)\`, grain stretched along one axis | couples-materials 18 |
| cracked mud, crackle glaze | \`voronoiBorder\` (constant-width cracks) | pattern swatches |
| tiles, honeycomb, scales | \`hexGrid\` + \`hexEdgeDistance\` bevels, per-tile \`hash12\` color | pattern swatches |
| checkerboard floors | \`filteredChecker\` with ray-footprint width | raymarched SDF scene |
| rust, dirt, wear | \`fbm\` masks biased by gravity and curvature, edge wear from AO | couples-materials 15-16 |
| metal, plastic, ceramic | \`shadePBR\` roughness/metallic, \`envBRDFApprox\` sky reflections | rendering-pipeline "Lighting" |
| weaves, mazes, circuits | \`truchetArcs\`, \`domRepeatMirror\` | pattern swatches |

## 2D graphics and motion design

| Subject | Build with | Formulas |
|---|---|---|
| poster, landscape silhouette | ridges from \`fbm\` lines, layered back to front, \`mixOklab\` sky | 2D SDF poster |
| icons, UI shapes | \`sdRoundedBox\` (per-corner), \`sdCircle\`, \`strokeAA\` | couples-materials 3-4 |
| loaders, gauges, rings | \`sdArc\`, \`opOnion\`, time-driven aperture | couples-materials 25-26 |
| charts, badges, signage | \`sdPie\` (pie charts, radar sweeps), \`sdHorseshoe\` (magnets, U-bends), \`sdParabolaSegment\` (arches, domes), \`sdEgg\` (eggs, drops, cartoon heads) | library-index (sdf2d) |
| kaleidoscopes, mandalas | \`domPolar\`, \`domFold\`, \`cosinePalette\` | sdf-library-guide "Repetition" |
| retro sunsets, synthwave | \`filteredStripes\`, \`filteredGrid\` in perspective, \`tonemapNeutral\` | 2D SDF poster |
| looping animation | integer-frequency \`cos(TAU * k * time)\`, \`cosinePalette\` with integer c over \`time\` | couples-materials 25 |

## Formal names to subjects

The formula files name operators by geometry so they stay reusable. Typical subjects:

| Formal name | Typical subjects |
|---|---|
| bilobed (organic) carrier | head + cranium, torso + pelvis, gourd, snowman, peanut |
| paired concavity carve | eye sockets, nostrils, dimples |
| parametric arc aperture curve | eyelids, mouths, smiles, slits |
| soft parametric groove | lip line, crease, seam, wrinkle |
| anisotropic strand field | hair, fur, grass blades, fibers |
| ellipsoidal shell clipped by half-space | eyelid, helmet, beetle shell, hood |
| radial row-cell space | brick tower, beehive, pinecone, shingled roof |
| interstitial shell | mortar, grout, membrane between cells |
| accumulation mask | snow, dust, moss on top surfaces |
| coverage field | clouds, foliage canopy, fog banks |
| sparse stochastic spot field | freckles, stars, sparkles, pores |
| stratified material channels | rock / grass / snow layering |
`

export const EXAMPLE_SELECTION = `# GLSL Studies example selection

Search the README in gokayfem/glsl-studies by subject and open the source linked from the closest preview. For the
original collections, a local checkout can print the complete fragment with
\`python3 tools/studies.py source volumes/23\`. For sculpt, materials, volumes and interfaces the runnable
fragment lives under \`animated/\`. Their \`lib/\` modules may require common layers and earlier studies. Use
\`python3 tools/studies.py source sculpt/13 --library\` to resolve them. Other collections use \`lib/\` for the
complete shader. Check \`credit.md\`, \`LICENSE\`, \`THIRD_PARTY_NOTICES.md\` and the specific header before reusing code.
Keep the applicable notices. The finished effect has no network dependency on either repository.

For the standard original study, use the actual framebuffer size for \`uResolution\`. In GLSL and WGSL compute
study seconds as \`3.0 * fract(time)\` and use the loop branch where \`uLoop\` exists. A 4:3 view at phase 0.4
corresponds to the still at 1.2 seconds. Verify per-study controls in source before binding globals. A generic
control name can drive a gust in one scene and a diagnostic in another.

The \`showcases/\` comparisons come from shader-skills. Use 16:9, seconds and a zero-based frame counter.
Compare the baseline and applied function at the same inputs. Read the underlying multipass graph before
porting a simulation. In particular, the jump flood example uses a nearest-filtered 256 × 256 RGBA32F
ping-pong texture. Seed at reset, halve the jump from 128 to 2 over successive updates, then take the unit
step in the image pass and preserve the sign. Match integer texel reads with GLSL \`texelFetch\` and WGSL
\`textureLoad\` and check the boundary coordinates explicitly.

## Choose by motion and contact

| GLSL Studies source | What to inspect in the effect |
|---|---|
| \`coupled/11\` pond after rain | Freeze the impact point from the leaf pose at release. Start the ripple at impact. Delay the fish response by distance divided by wave speed and ease it back before the next event. Compare the front and fish masks separately. |
| \`collective/03\` school splitting around a rock, \`fluids/02\` cylinder wake | Check clearance at the obstacle, downstream convergence and stable IDs. Distinguish analytic paths from transported state. |
| \`growth/02\` roots around stones, \`locomotion/01\` inchworm, \`everyday/01\` settling leaves | Anchor contacts in object or world space. Isolate the leading edge or planted endpoint at the reversal. |
| \`microscopic/02\` cilia, \`resonance/03\` Chladni plate, \`astronomy/03\` shepherd moon | Separate spatial phase from the loop oscillator. Inspect a node, a traveling crest or the moving gap at several phases. |
| \`memory/01\` fogged glass | Compare the passing fingertip and the decaying trace. Reconstruct a known path analytically or persist the field for interactive input. |
| \`terrain/63\` flooded valleys, \`terrain/67\` desert pavement | Share a water datum across the catchment. Transition from resolved stones to filtered detail as their projected size shrinks. |
`

export const RESEARCH_STUDIES = `# Research studies

Use the shader-skills \`templates/\` and \`multipass/\` sources to trace the math and debug paths. Verify
that both languages support the technique in the target host. The upstream relativity, splat and transfer
modules describe techniques that may require local implementations.

- **Optics and relativity.** In \`morpho\`, keep pigment and veins in wing space and vary the structural return with orientation.
  In \`comb-jelly\`, intersect the ellipsoid twice, attenuate the far comb rows through the gel and add the near
  rows last. In \`lensed-disk\`, integrate the Schwarzschild orbit in its plane with bounded angular steps.
  For inverse radius u in Schwarzschild units use u″ = 1.5u² − u. Check capture, escape and disk crossings.
  Cache a ray path only while the camera and geometry it depends on remain fixed.
- **Feedback.** For \`reaction-diffusion\`, store concentrations in RG, read a four-neighbor Laplacian, apply
  diffusion, reaction, feed and removal at fixed steps, then derive relief from the resulting field.
  For \`tidal-inlet\`, reconstruct face depths above the higher bed or gate, bound total outgoing flux by available water
  and use each face flux with opposite signs in neighboring cells. Track boundary flow and sediment separately.
  A closed gate and still lake should preserve volume and show no spurious current.
- **Distance fields and Gaussian splats.** For \`mesh-sdf-baker\`, compare the sampled field with exact triangle distance
  and winding sign, subtract an error margin from steps and refine bracketed hits. For \`seed-head-splats\`,
  reject near-plane crossings before projection, transform covariance into screen space and check eigenvalues.
  When widening tiny ellipses, scale opacity by the square root of the old to new determinant ratio. Compare
  accumulated coverage in motion. See \`shader-craft-rendering-pipeline\` for filtering, transport and history.
`

export const WORLD_RENDERING = `# World rendering

Start with camera motion and the gaps between layers. Use shader-skills' world templates for the shot.
Inspect the native graph for retained light transport. When adapting a WebGPU world, trace the host bindings and
camera transforms that supply the WGSL. Identify substitutes for mesh generation, atlas baking and streaming.

- **Currents and light.** In \`streamline-press\`, integrate in both directions and taper paper-noise samples
  along the streamline. In \`kelp-passage\` keep blade bases anchored. In \`sponge-shelf\` compare inner and outer
  wall normals. Orbit \`ribbed-wreck\` until ribs overlap and view grazing-ray cost. For \`tide-observatory\`
  separate the moon's silhouette from its sunlit fraction. Turn fog off to check the depth layers.

## Light transfer

For a room, use visibility, patch area, facing cosines and inverse squared distance to weight diffuse exchange.
Limit the sum of transfer weights. Seed direct illumination, then gather each iteration from the last complete
solution in a separate floating-point texture. Invalidate it when the lamp, geometry or reflectance changes.
Compare direct light alone with the full result. For a curled leaf, keep front and back spherical harmonic
coefficients in identical order in GLSL and WGSL. Reconstruct irradiance for the lamp direction before applying
local pigment and Beer-Lambert transmission. Inspect negative ringing near the fold against direct evaluation.
`
