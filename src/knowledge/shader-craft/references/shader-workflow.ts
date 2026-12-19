// Adapted for Noisemaker effects from gokayfem/shader-skills skills/shader-art-coding/references/shader-workflow.md
// at c6b9cbd0deab5a3ccc1bdc62285e6c07d9669e60 (MIT, Copyright (c) 2026 gokayfem).
// Also adapted from frame-budgets.md in the same directory.
// See ../license.ts for the MIT notices and ../provenance.json for source paths and revisions.

export const SHADER_WORKFLOW = `# Shader Workflow

Use this workflow when creating or revising procedural effects.

## Contents

- 1. Visual Contract
- 2. First Visible Pass
- 3. Layering Order
- 4. Debug Views
- 5. Refinement Strategy
- 6. Review Checklist

## 1. Visual Contract

Before coding, define the image in operational terms:

- Subject: what the viewer should recognize first.
- Camera: orthographic, perspective, low angle, portrait, macro, wide heightfield, flythrough.
- Spatial model: 2D masks, heightfield, SDF scene, volumetric field, post effect (a filter on \`inputTex\`).
- Materials: matte, waxy, stone, subsurface, glass, metal, mist, density-field, painted ink.
- Composition: silhouette, foreground/midground/background, focal contrast, empty space.
- Describe how the subject changes with the camera locked. Pick a cause, what responds to it and how the
  response reaches adjacent features. Use a periodic function of \`time - delay\`. A signal delayed by branch
  length can open flowers in succession. A pressure wave delayed by depth can open successive chambers.
  Keep temporal noise coordinates separate from spatial placement. A loop in noise space can change a
  material while the object stays still.

If the person only gives a vague style, choose a small concrete scene and state it.

## 2. First Visible Pass

Make the effect visible before making it clever:

1. Normalize coordinates with aspect preservation.
2. Draw a background gradient or sky.
3. Add one primitive, mask, SDF, or height profile.
4. Add a single color ramp or diffuse light.
5. Confirm orientation and scale with debug colors.

Judge the first pass by what a viewer sees at the intended size. Can they follow the main shape, its motion and
its relation to the background? Keep a working default program and render a baseline before detailing it.
For a collection, compare silhouettes and motion side by side. If two effects differ only by palette or speed,
give each a distinct operation on shape, space, light or the incoming image. Keep the same surface meanings and
controls across related effects so an artist can exchange them without rewiring the composition.

## 3. Layering Order

Build in layers that can be debugged independently:

1. Domain and camera.
2. Large forms.
3. Repetition or variation IDs.
4. Secondary forms and cuts.
5. Material assignment.
6. Lighting and shadows.
7. Atmosphere and depth cues.
8. Surface detail.
9. Color grade and antialiasing.

For 3D SDF scenes, keep geometry and material ID decisions close together. For 2D drawings, keep masks named by visual role rather than math trick.

## 4. Debug Views

Add cheap debug modes while developing:

- Raw SDF distance as grayscale.
- \`abs(d)\` contour bands for surface inspection.
- Normal direction as \`0.5 + 0.5*n\`.
- Material ID as flat colors.
- Raymarch step count heatmap.
- Height/noise octave contribution.
- Masks for foreground, midground, atmosphere, and highlights.

Gate them behind an agent-only \`debugMode\` global with \`define: "DEBUG_MODE"\`, using the shader-craft numbering
(0 final, 1 distance, 2 normals, 3 ids, 4 steps, 5 masks, 6 lighting terms); see \`shader-craft-composition-and-debugging\`.
Render each view for the person while building, and remove the global and its branches before delivery.

## 5. Refinement Strategy

Refine from global to local:

- Proportions before details.
- Silhouette before material texture.
- Value structure before hue variation.
- Lighting direction before shadow polish.
- One noise layer before many octaves.
- Performance after the visual target is clear.

Review every effect individually, including members that share code. Keep the camera, resolution, seed, input,
control values and times with the baseline. Use several phases, including demanding poses, crossings and views
on either side of the loop seam. For simulations replay the same reset, warm-up and input sequence. For filters
include a recognizable asymmetric subject over transparency. For audio compare silence and isolated bands at a
fixed phase, then play a representative passage to judge phrasing.

Watch adjacent effects together with their cameras fixed. If several could be made from a still by
panning, rocking or orbiting it, rework the shapes, propagation and timing. Check that a change of
speed, palette or viewpoint does not account for all the variation. Compare adjacent steps both sides
of the seam for matching velocity. Check reflections and shadows follow the geometry.

Inspect the strip at thumbnail size for a focal point, balance and negative space. At delivery size check
occlusion, contact, alpha fringes, highlight clipping and fine detail. Watch transitions and reversals for
sliding, popping and shimmer. Anchor detail in the space where it forms. Pick a specific frame and predict
what a diagnostic view will reveal. If a branch disappears during a gust, draw its bounds. If it stays inside
them, inspect the hit distance and material ID before changing shading. If a distant light shows
through an opaque foreground object, check its coverage and depth before dimming the light. If the geometry
reads clearly but looks flat, try a supported depth cue such as contact shadow or atmospheric falloff.

Change the responsible pass in both languages. Compare the original and revised frames under identical conditions,
then try a time or angle withheld from tuning. Keep the change only if it improves the intended read without
spoiling another view or breaking the effect contract. Repeat for the next visible issue. Recheck the same
sequence after optimization. Describe the observed problem, the change, its visible impact and any remaining
limitations. A successful compile or a low average pixel error cannot establish visual quality.

For profiling and optimization see \`shader-craft-frame-budgets\`.

## 6. Review Checklist

Before finalizing:

- The code has a clear coordinate/camera section.
- Art controls are globals with visual names, ranges and defaults; remaining constants have comments where useful.
- Loops are bounded and have escape conditions.
- Main objects read in silhouette.
- Materials differ in value, roughness, or lighting response, not only hue.
- The effect has antialiasing for sharp masks or edges.
- Lighting happens in linear color; picked colors are decoded with \`srgbToLinear\`.
- The final color is exposed, tonemapped (per AA sample), then encoded once with \`linearToSrgb\` and dithered.
- No sine hashes, no \`?:\` on structs, no hardwired \`o0\` to \`o7\`, no global named after an engine uniform.
- Every time-driven value is equal at time 0 and time 1 (whole cycles per loop).
- The GLSL and WGSL programs render the same image.
- The bundled programs pass \`checkShader\`.
- The agent-only debug and time controls are gone.
- The response explains the globals a person can tune.
`

export const FRAME_BUDGETS = `# Frame budgets

- Fix the framebuffer size, quality, seed, inputs, exposure, camera path and simulation history. Choose a typical
  view, the slowest beat and a detail at risk. Separate startup, streaming and shader compilation from warm play.
- Time the complete effect, isolate one pass, then restore the whole workload. A big change with resolution
  points to pixel cost. Check march steps and shadow samples before reducing resolution. For shafts, compare
  a smaller internal target and inspect depth edges. A cached field must be invalidated when its inputs change.
- Warm both versions. Alternate baseline, candidate, candidate, baseline to reveal drift. Report device, backend,
  timing method, sample count, median and p95 milliseconds and run-to-run spread. Overlapping runs can be
  inconclusive. GPU timestamps, CPU submission and displayed frame intervals measure different work. A readback
  includes synchronization. Keep captures and \`renderAt\` calls out of playback timing.
- Recheck moving edges and the fixed crop at the original settings. If the brief sets a budget, report the
  shortfall and the visible cost of the proposed tradeoff before changing the target.
`
