// Adapted for Noisemaker effects from gokayfem/shader-skills prompts/video-to-shader-prompt.md
// at c6b9cbd0deab5a3ccc1bdc62285e6c07d9669e60 (MIT, Copyright (c) 2026 gokayfem).
// The licence text is in ./license.ts; the upstream record is ./provenance.json.

export const SHADER_CRAFT_VIDEO_TO_EFFECT = `# Recreate a reference video as a Noisemaker effect

Follow the shader-craft workflow (\`SHADER_CRAFT_WORKFLOW\`) to recreate the reference clip below as a Noisemaker
effect: a definition plus a GLSL and a WGSL program for every pass. Multiple passes, internal textures and
feedback/state textures are available; nothing has to fit in one pass.

**Scope:** This workflow creates procedural interpretations of reference videos. It is not intended for
photographic-quality reproductions.

**Who runs this workflow:** a person's own coding agent, connected to the app's agent commands. Shade's in-app model
does not run it.

**App commands this workflow uses:**

- \`renderAt({ time, maxDimension, format })\` renders a fresh frame at normalized time \`time\` (0..1) and returns an
  image.
- \`setLoopDuration({ seconds })\` sets the loop length.
- \`setBackend({ backend: 'webgl2' | 'webgpu' })\` switches the rendering backend.
- \`checkShader\` runs the shader-craft checker on a program; \`bundleShader\` inlines the shader-craft library
  functions a program uses.

To sample the effect at second s of a clip of length L: call \`setLoopDuration({ seconds: L })\` once, then
\`renderAt({ time: s / L })\`.

Fill these in before starting (leave a line blank to let the agent measure it from the video):

- **Reference video:** \`<a path or link the person provides>\`
- **Effect name:** \`<func name>\` (the effect's DSL function name; the effect is \`user.<func>\`)
- **Must keep:** \`<the beats or objects you care about most, or blank>\`
- **Allowed to skip:** \`<anything you already know you do not want, or blank>\`
- **Playback target.** Device, drawing buffer size, budget, required sync points and loop length.

The video is the spec. Nothing in this document describes its content; you derive all of it from the frames
(section 1) and get the breakdown approved before building.

## 0. Quality bar (read first; overrides anything below that conflicts)

Preserve the requested look and action within the specified budget. If the faithful version exceeds it, measure
the shortfall and describe the visible tradeoff before changing the brief. Apply the checks that match the shot.

- **Timing.** Use presentation timestamps relative to the start of the clip, especially for variable frame
  rates. Compare adjacent frames at contact, reversal, occlusion and changes in speed. Preserve intentional
  cuts, holds, skids and fixed cameras. Track a stationary landmark to separate camera drift from object motion.
- **Contact.** Track planted anchors relative to their supporting surface. Integrate cadence over time when
  speed changes. Fit airborne motion to takeoff, apex and landing. Check rolling travel against spin. Match
  secondary movement to observed lag and settling. Use analytic responses when arbitrary seeks must work.
- **Detail.** Inspect the silhouette, secondary forms and surface detail at delivery size. Measure positions,
  proportions and colors on the original pixels. Enlarge crops for inspection only. Distinguish visible
  structure from inferred geometry. Avoid adding detail that covers a defining shape or movement.
- **Comparison.** Render the same presentation times on WebGL2 and WebGPU with \`setBackend\`. Match exposure,
  seed, aspect and quality. Use a full frame, an aligned crop and a short synchronized sequence. Fix the most
  visible error, then test a nearby time withheld from tuning. Record the timestamp of the worst remaining error.
  For retained state replay equal steps from reset. \`renderAt\` pauses and samples a phase with zero elapsed
  simulation time. It neither resets nor reconstructs history.

## 1. Reference breakdown (do this first, then stop for approval)

Inspect the clip before writing shaders. If the source is unreadable, identify the missing material. Keep the
breakdown in the conversation and obtain approval as required by the app's authoring contract. For each visible
effect use \`shader-craft-example-selection\` to find a close GLSL Studies source or paired local example. Identify
what transfers, its license, the proposed representation and the shot that will test it.

1. **Clip facts.** Duration L, frame dimensions, aspect, cuts, delivery rate if specified and whether it loops.
2. **Shot timeline.** For each beat mark onset, peak, release and any required synchronization. Sample more
   densely where motion changes. Record what appears, its position and which edge disappears at an overlap.
3. **Object inventory.** For every object that is ever larger than about 2 % of the frame: its parts, shape language,
   size relative to a known reference (the main character's height is usually the best ruler), position relative to
   other objects, and the frames where it is best seen. Measure sizes and positions from several frames, and check
   that they agree.
4. **Character or subject sheet:** parts, proportions, colors, materials, and how each part moves (primary motion,
   secondary motion).
5. **Motion log:** speeds, gait (stride, cadence), pauses, jumps (takeoff, apex, landing times), and the props it
   interacts with, with times. Note where the timing is uneven (pauses, settling), since that is easy to miss.
6. **Camera log per beat:** position relative to the subject (behind, above, side; distance as subject heights),
   framing (subject size and position in frame), tilt, how it moves between beats (follows, holds, pulls back,
   rushes in), and an estimate of the field of view.
7. **Light and palette:** sun direction in frame terms, key, fill and shadow colors, sky gradient, fog or haze, and
   sampled sRGB values for the main surfaces (character parts, ground, vegetation, rock, sky top and horizon).
8. **Style notes:** the look (toon, stylized PBR, clay), edge softness, saturation, grade, bloom, depth of field.
9. **What you cannot reproduce exactly,** and the substitute you propose for each (section 9 decides).

## 2. Goal and priorities

Match the approved beats, framing, motion, palette and light. Select a diagnostic for each uncertainty.
For an overlap, inspect flat material IDs around the crossing. For a moving highlight, freeze the pose and
vary the light to distinguish a surface reflection from a screen effect. Compare again during playback.

## 3. Comparison tools

Use the host's rendering and playback commands. Keep comparison tools out of the repository and the delivered effect.

- **Frame viewer:** renders the effect at chosen times (\`renderAt\` after \`setLoopDuration({ seconds: L })\`), a crop
  or zoom of them, and a live view with frame timing.
- **Side-by-side:** the reference frame and the render at the same time, full frame or the same crop.
- **Pixel measurement:** mean RGB and 10/50/90 percentiles over a cropped region in both images, filtered by a simple
  class test (green-dominant for grass and foliage, red over green over blue for soil).
- **Probe:** raw animation signals (subject root, feet, camera, props) sampled densely over time, flagging jumps and
  kinks, so every motion change can be shown to be smooth, or to have only the kinks that are physical (takeoff,
  contact). Read them from an agent-only debug view that writes the signals as colors.
- **Position readout:** world positions of the subject, camera and key props at given times, read back as floats
  from an agent-only debug view. Use it to reason about framing in numbers instead of by eye.
- **Diff and bench:** before/after image difference per beat, and a median frame time per beat, for any change that
  should not alter the look.

**Test the comparison before trusting it.** Mean colour per region can match while the picture is wrong: a flat grey
frame with the measured patch colours painted on passes a colour-only check.

- **Score renders that must fail.** Before milestone 2, run the comparison on a flat frame painted with the measured
  colours, a single frozen reference frame, and the reference frames shuffled in time. Any check that passes one of
  them is not measuring what it claims.
- **Add a layout signal.** Classify a coarse grid of cells (water, rock, foliage, …) by colour and report the share of
  cells that match the reference at each timeline row. Measure it on the reference itself first (two different
  shots; the same shot 1 s apart) so the number has a scale.
- **Optional: a fresh reviewer.** When your tool can start a subagent, have one with no access to the conversation
  or the source judge the side-by-sides against the applicable checks in section 0.

## 4. Scene construction

- **Model.** Choose from the measured shot. For graphic animation, composite 2D masks in layer order. For
  sculpted solids, use an SDF returning distance and material ID. For landscapes, combine a heightfield with
  separate solid intersections where needed. For clouds, integrate the visible density interval. Identify
  the layer or hit that owns each occlusion. Split passes only where the target host supports them.
- **Scale:** choose a visible reference length. Place everything from the
  measured relative positions, then tune against the side-by-sides.
- **Bounds and LOD:** a bounding volume around every object group; evaluate detailed SDFs only inside it, and blend
  the bound into the detail near its margin so the field stays continuous (soft shadows read the bound). Reduce noise
  octaves with distance. Cull distant set pieces per ray with \`iSphere\` or \`iBox\`.
- **Vegetation and ground cover:** near the camera, real clumps (a traced shell over the ground, for example);
  farther out, shading with patches and streaks. Flowers, bushes and trees are built from their parts (section 0).
- **Static data:** precompute anything constant per frame or per object (heights props stand on, rotations, hashes)
  as \`const\` arrays, regenerated by an agent-only debug view, never recomputed per marching step. Data too large for
  constants can be rendered once into an internal texture by its own pass.
- Assemble from the shader-craft library by name (search the \`shader-craft-library-*\` references). Never paste or
  re-derive library code, and respect the hard rules (no sine hashes, float literals, NaN guards, no derivatives in
  non-uniform loops or branches).

## 5. Animation

- Convert to clip seconds once. For a loop use \`CLIP_SECONDS * fract(time)\` in both shaders. The constant
  equals the length L set with \`setLoopDuration({ seconds: L })\`. For a one-shot sample, use
  \`CLIP_SECONDS * clamp(time, 0.0, 1.0)\` so phase 1 holds the end where the host preserves that phase.
  For inspection, \`START_TIME\` offsets the clip clock in seconds. A nonnegative \`FREEZE_TIME\` overrides
  that clock with the specified second. Remove these controls and their branches before delivery.
- Evaluate pose once per pixel before marching. Integrate keyed speeds and cadence analytically where possible.
  If state depends on prior frames, verify a sequence from reset. Keep intentional discontinuities on the
  observed frames. For a one-shot clip sample within the shot and hold its last pose for inspection. Explain
  the host's repeating playback and never invent a bridge across a cut.
- Props that interact with the subject (balls, doors, ropes) are keyed relative to the subject, so retiming the
  subject keeps them in place.
- Anything that cycles inside the clip (a gait, a flag, water) completes a whole number of cycles over the loop, or
  is matched across the seam (section 6).

## 6. Camera, light and atmosphere

- **Camera.** Reproduce the measured camera, including a locked view. Use damping only when the movement
  shows it. Compare the horizon and subject height at each beat.
- **Light:** key direction and color from the breakdown, sky and bounce fill, soft shadows that never go black, AO.
- **Sky, clouds, haze, god rays, particles:** as the breakdown shows. Cheap 2D or analytic versions are fine where
  the reference treats them as background (section 9).
- **Pipeline:** linear lighting, exposure, a tonemapper chosen by comparing measured saturation with the reference,
  \`linearToSrgb\`, vignette if the reference has one, and \`ditherTPDF\`. For loops, play through the seam twice. Check position,
  velocity, light and procedural phase. Use a fade only if the source has one.

## 7. Milestones

1. **Breakdown and tooling** (sections 1 and 3). Stop for approval in the conversation.
2. **Blockout and timeline:** stand-in shapes for everything, the subject moving through every beat, the camera
   following. Check every timeline row with \`renderAt\` (or the agent-only \`FREEZE_TIME\`) against the reference.
3. **Motion and detail.** Verify action, secondary responses, contacts and occlusion in motion. Match subject
   and environment with measured close-ups, then match lighting and atmosphere.
4. **Review.** Compare every beat on both backends. Correct the largest mismatch and repeat the original
   and withheld frames. Report remaining errors or unverified checks.
5. **Performance.** Compare warm runs of a typical beat and the most expensive beat using the same size,
   quality and timing. Follow the frame budget method in \`shader-craft-frame-budgets\`.

## 8. Controls and deliverables

- **Controls while building:** an agent-only \`debugMode\` global with \`define: "DEBUG_MODE"\` (the shader-craft views,
  plus a timeline overlay, motion curves and raw motion signals), \`START_TIME\` and \`FREEZE_TIME\`. Remove all three
  and their branches before delivery.
- **Delivered controls:** globals for the art controls a person should tune (camera offsets and FOV, sun, palette,
  fog, timing keys where retiming makes sense), an \`AA\` and quality choice as \`define\` globals, and toggles for
  expensive features. Named constants hold the rest of the keyed timeline, including \`CLIP_SECONDS\`.
- **Deliverable:** the effect: its definition plus the GLSL and WGSL source of every program, each bundled with
  \`bundleShader\` and passing \`checkShader\`, rendering the same image on both backends. Report in the conversation:
  a tuning guide, the simplifications and why, evidence for each applicable check in section 0,
  measured color matches and timings on each backend. Keep the breakdown in the conversation.

## 9. Simplifications

Use the approved omissions. Keep details that explain the shot, including focus, shadows and background
action where they matter. Identify each approximation and the frame where it is most visible. If a required
effect needs a different host or changes the requested deliverable, explain the constraint and get approval.
`
