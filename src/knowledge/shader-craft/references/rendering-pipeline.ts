// Adapted for Noisemaker effects from gokayfem/shader-skills skills/shader-art-coding/references/rendering-pipeline.md
// at c6b9cbd0deab5a3ccc1bdc62285e6c07d9669e60 (MIT, Copyright (c) 2026 gokayfem).
// Also adapted from material-sampling.md, vegetation-habitats.md and forest-lod-temporal.md in the same directory.
// GLSL Studies by Gökay Aydoğan (gokayfem/glsl-studies) supplies additional examples.
// See ../license.ts for the MIT notices and ../provenance.json for source paths and revisions.

export const RENDERING_PIPELINE = `# Rendering Pipeline

The order of operations for a finished frame, and the shader-craft library functions for each stage. Most "it looks off"
problems are pipeline problems: lighting in sRGB, tonemapping after gamma, averaging HDR samples, double encoding,
or fog that ignores the sky.

## Contents

- Frame anatomy
- Raymarching
- Lighting
- Shadows, occlusion, thickness
- Color and materials
- Material sampling, vegetation and temporal history
- Sky, fog and aerial perspective
- Volumes
- Exposure and tonemapping
- Antialiasing and filtering
- Performance checklist

## Frame anatomy

\`\`\`text
for each AA sample:
    camera ray -> march -> normal -> material -> lights (key, fill, bounce, specular) -> fog/atmosphere   [linear HDR]
    exposure, vignette, grain                                                                            [linear HDR]
    tonemap                                                                                               [linear 0..1]
average samples -> linearToSrgb (exactly once) -> ditherTPDF -> fragColor
\`\`\`

\`\`\`glsl
uniform int frame;   // engine uniform: counts frames, never wraps, does not loop

vec3 finishPixel(vec3 hdrSum, float samples, float exposure, vec2 pixel) {
    // hdrSum must already be tonemapped per sample; this averages, encodes once, then dithers.
    vec3 c = hdrSum / samples;
    return linearToSrgb(c) + ditherTPDF(pixel, frame);
}
\`\`\`

Call it with \`gl_FragCoord.xy\` as the pixel. Seeding the dither with \`frame\` makes it change every frame, so two
renders of the same \`time\` differ by up to one 8-bit step; pass 0 for the frame when a still must be reproducible.

Tonemap each sample before averaging: averaging raw HDR lets one sample that hits the sun dominate, so bright edges
stay aliased.

## Raymarching

- \`raymarch(ro, rd, tmin, tmax, stepScale)\` returns \`vec3(t, materialId, steps)\`, with \`t = -1\` on a miss.
- Clip \`[tmin, tmax]\` analytically before marching: \`iBox\` / \`iSphere\` around the scene, \`iPlane\` for the floor.
  Steps spent in empty space are the most common cost.
- The hit threshold grows with t (pixel footprint), so far geometry does not burn steps or shimmer.
- \`stepScale\` < 1 only when the field has Lipschitz > 1 (see \`shader-craft-sdf-library-guide\`).
- \`calcNormal(p, eps)\` with \`eps = 0.0005 * t\` filters normals in the distance and avoids sparkle.
- Over-relaxation (step \`1.2 * d\` and fall back when consecutive spheres don't overlap) saves 15-20% on exact fields
  but voids the safety guarantee for bounds; use it only after the scene is final.

## Lighting

Artist units: a light of color C lights a white Lambert surface facing it to C. \`shadePBR\` and \`specularGGX\`
already include \`NoL\`, and π is folded in, so lights multiply directly.

Outdoor rig (the default for landscapes and objects in daylight):

\`\`\`glsl
vec3 outdoorLight(vec3 p, vec3 n, vec3 v, vec3 albedo, float rough, float metal,
                  vec3 sunDir, vec3 sunCol, float shadow, float ao) {
    vec3 key = shadePBR(n, v, sunDir, albedo, rough, metal) * sunCol * shadow;
    vec3 sky = albedo * (1.0 - metal) * hemisphereLight(n, vec3(0.30, 0.40, 0.55), vec3(0.15, 0.12, 0.10)) * ao;
    vec3 bounceDir = normalize(vec3(-sunDir.x, 0.0, -sunDir.z));
    vec3 bounce = albedo * (1.0 - metal) * sunCol * 0.08 * clamp(dot(n, bounceDir), 0.0, 1.0) * ao;
    vec3 f0 = mix(vec3(0.04), albedo, metal);
    vec3 refl = reflect(-v, n);
    vec3 spec = envBRDFApprox(f0, max(dot(n, v), 0.0), rough) * simpleSky(refl, sunDir) * ao
              * smoothstep(-0.1, 0.3, refl.y);
    return key + sky + bounce + spec;
}
\`\`\`

Rules that keep it believable:

- AO darkens fill lights only, never the sun. The sun is handled by its shadow.
- Keep albedo around 0.05-0.7 (linear) and brighten the lights, not the albedo. Snow is about 0.85, charcoal 0.04.
- Warm key, cool fill: the sky term is blue, the bounce is the ground color.
- Organic materials: \`wrapDiffuse\` for soft terminators, \`translucency\` with \`sdfThickness\` for backlit leaves, ears
  and wax, \`rimLight\` for separation from the background.

## Shadows, occlusion, thickness

- \`softShadow(p + n * 0.002, sunDir, 0.01, tmax, k)\`: k is about 1 / (light angular size). 8 is soft, 32 is crisp.
  Offset the origin along the normal to avoid self-shadow acne.
- \`calcAO(p, n, scale)\`: scale is the sampling reach in scene units (about 0.1-0.2 of the object size).
- \`sdfThickness(p, n, depth)\`: an "inverse AO" sampled inside the surface; drive translucency with it.

## Color and materials

- Light in linear. Colors you pick (hex codes, \`cosinePalette\` presets) are sRGB-encoded: decode with
  \`srgbToLinear\` before using them as albedo or light color.
- Mix colors in Oklab (\`mixOklab\`) for gradients without muddy mid-tones; generate hue families with
  \`oklchToLinearSrgb(vec3(L, C, h))\`, keeping L and C fixed so the swatches have equal weight.
- \`blackbody(kelvin)\` gives physically plausible light colors: 1800 K candle, 3200 K tungsten, 5500 K sun, 6500 K
  overcast, 10000 K blue sky.
- Metals have no diffuse: \`metal = 1\` with \`albedo\` as the specular color (gold \`vec3(1.0, 0.78, 0.34)\`).

## Material sampling, vegetation and temporal history

Use \`shader-craft-material-sampling\` for grain and local masks, \`shader-craft-vegetation-habitats\` for rooted
plants and \`shader-craft-forest-lod-temporal\` for reprojection, coverage and shimmer. For diffuse light transfer
and underwater scenes see \`shader-craft-world-rendering\`.

## Sky, fog and aerial perspective

- \`simpleSky(rd, sunDir)\` is a cheap gradient with sun glow. \`atmosphereSky(rd, sunDir, heightKm, intensity)\` is
  physically based (Rayleigh + Mie + ozone); work in kilometers.
- Fog must use the sky color, or distant objects turn grey against a blue sky:
  \`col = mix(col, sky, distanceFog(t, density))\`, or the analytic \`heightFog\` for valley mist.
- Aerial perspective with a physical sky: attenuate by \`exp(-t * atmosphereExtinction(...))\` and fill with the sky
  color in a horizon-clamped direction: \`normalize(vec3(rd.x, max(rd.y, 0.02), rd.z))\`. Below the planet's horizon
  the sky integral jumps (the ray starts hitting the ground), which prints a hard horizontal seam across terrain.
- Sun: \`sunDisk(rd, sunDir, angularRadius, pixelAngle)\` times a bright color (10-50). It is antialiased and
  limb-darkened.

## Volumes

Check the installed library before adopting upstream fixes. For a ray parallel to a box face, reject an origin
outside that slab and leave the interval unconstrained inside it. Never multiply zero by an infinite reciprocal.
At zero height falloff use the uniform fog limit \`1.0 - exp(-density * distance)\`.

For nonnegative extinction and step length ds, let x be their product in each color channel.
Accumulate the source scaled by incoming transmittance and \`ds * (1.0 - exp(-x)) / x\` before updating
transmittance. Near zero use the limit
\`ds * (1.0 - x/2.0 + x*x/6.0)\` in place of the quotient including ds. A transparent channel still carries
emission. Use a safe denominator even in an unselected WGSL expression. Check a transparent channel next to
an absorbing one, then halve ds and compare with the analytic constant-density slab.

For sparse fog, include all interpolation neighbors in each brick's extinction bound. Traverse brick intervals
in ray order. Count bound violations and exhausted step budgets separately. Compare noisy transmittance
estimates averaged across seeds with a deterministic fine march. A single matching frame cannot establish bias.

- Inspect the installed \`volumeStep\` on both backends. A clamped denominator alone still suppresses emission
  at zero extinction. When necessary apply the per-channel integral above in both shaders.
- Phase in artist units: multiply \`phaseHG\` / \`phaseDualHG\` by 4π so isotropic scattering is 1 and the sun term is
  on the same scale as an ambient color. Without that, the ambient term dominates and clouds look flat.
- Clouds: density = coverage-remapped fBm times a height profile; light-march 4-6 samples toward the sun with a
  cheaper (fewer octave) density; \`beerPowder\` on the direct term; \`phaseDualHG(mu, 0.75, -0.25, 0.75)\` for silver
  linings.
- Jitter the march start per pixel (\`interleavedGradientNoise(floor(gl_FragCoord.xy), frame)\`) to trade slicing
  bands for fine noise; exit once transmittance drops below 0.01. Without a pass that accumulates frames, the
  jitter shows as fine grain that changes every frame; use the pixel-only overload for a stable still.

## Exposure and tonemapping

| Tonemapper | Use |
|---|---|
| \`tonemapAgX\` (default) | 3D scenes, glows, fire, skies, volumes: highlights roll off to white with no hue skew |
| \`tonemapAgXPunchy\` | stylized 3D with more contrast and saturation |
| \`tonemapNeutral\` | 2D art, product shots, palette-faithful work: [0, 0.76] passes through untouched |
| \`tonemapACES\` | the saturated filmic look; darker, so raise exposure about 1.6x |
| \`tonemapReinhard\` | quick previews |

Expose first (\`col * exposure\`), then tonemap, then encode. A purely LDR 2D piece can skip tonemapping. Never
tonemap or encode twice: a washed-out, low-contrast image usually means double encoding.

## Antialiasing and filtering

- Supersampling: loop \`i < AA\` with \`aaOffset(i)\` (R2 sequence), tonemap per sample, average, then encode.
- 2D shapes: \`fillAA(d, px)\` and \`strokeAA(d, halfWidth, px)\` with \`px = 2.0 / resolution.y\` work everywhere.
  \`fillAA(d)\` uses derivatives and is only valid outside branches and loops.
- Patterns on surfaces: filter instead of supersampling. \`filteredChecker\`, \`filteredGrid\` and \`filteredStripes\`
  integrate over the pixel footprint. In a raymarcher the footprint is \`t * 2.0 / (resolution.y * focal)\`, which
  needs no derivatives.
- For filtered fBm, convert the footprint into cells per sample. In a volume take the larger of pixel width
  and ray step in the same space. Multiply each octave by \`1.0 - smoothstep(0.25, 0.5, width)\` and scale width
  by the octave frequency ratio. Normalize by the requested spectrum so dropping detail does not boost the
  lower bands. Return zero for no octaves. Use the same bounds and weights in both shaders.

## Performance checklist

- Bound the march (analytic clip) and keep \`RAYMARCH_MAX_STEPS\` reasonable; check \`DEBUG_MODE\` 4 while building.
- Put expensive sub-scenes behind a cheap bounding test: \`float b = sdBox(p - c, size); if (b > res.x) return res;\`.
- Evaluate detail noise only where the base field says it matters (clouds: skip when coverage is 0).
- Use fewer octaves for shadow, AO and light-march samples than for the primary hit.
- Prefer analytic derivatives (\`gradientNoiseD\`) over 4-6 extra noise evaluations for normals.
- Put heavy post-processing (blur, bloom) in its own pass on a smaller internal texture (for example \`width: "50%"\`),
  and make costly features a \`define\` global so the compiler removes them when they are off.
`

export const MATERIAL_SAMPLING = `# Stochastic material sampling

In the shader-skills patinated brass example, split each cell into triangles. Use the same integer vertex ID
on both sides of an edge. Hash it to a local rotation and offset. Blend the three transformed grain samples
with barycentric weights. Squaring and renormalizing the weights retains contrast. Keep trim, lettering and
engraved recesses in authored coordinates. Debug the grain, recess and their product as RGB. Blue must disappear
outside the green mask, even under a moving light.

For textures, take gradients of the continuous UV before any cell-dependent branch. For a rotation R and offset b,
sample at R·uv + b with gradients R·dx and R·dy. Use \`textureGrad(tex, uv2, gx, gy)\` in GLSL and
\`textureSampleGrad(tex, samp, uv2, gx, gy)\` in WGSL. Apply the same transform to color, normals and roughness.
Bring tangent-space slopes back into one frame before blending. Differentiate the final blended height for
relief so changes in the weights affect the normals. Keep masks linear. Inspect a grazing view in motion.
`

export const VEGETATION_HABITATS = `# Vegetation habitats and anchored wind

In Woodland Edge, choose stable candidate roots from world-cell IDs. Exclude open water, derive moisture from
bank distance and use accepted crowns to estimate shade at each understory root. Widening the wet bank should
change species without reseeding the grove. Opening a clearing should change canopy cover without moving water.

Apply wind and contact to the rest pose. Give the root zero displacement, rotate the normal with the stem,
expand bounds for the furthest tip and shorten steps through distorted SDFs. Evaluate the same parent bend
at every detail level. For interactive contact use an internal texture with displacement and recovery velocity.
Keep the grid anchored in world space as the camera moves. Clear newly exposed cells before updating them.
Check a stationary root, the tip at maximum gust and the trail left after the contact ends.
`

export const FOREST_LOD_TEMPORAL = `# Forest LOD and temporal shimmer

Share parent bend, seed and shading between individual branches and a distant crown. For positive forward
depth z, vertical focal length f in half-frame units and framebuffer height H, an omitted transverse detail e
spans \`e * f * H / (2.0 * z)\` pixels.
Cull behind-camera instances before division. Blend over an error interval. Test a resize and a moving view.

An atlas needs matching coverage, normal, depth and material data. Select the view in tree space. Gate depth
by coverage, sample it with nearest filtering and refine the ray hit within the slice. Keep color filtering
inside the tile. A flat card cannot reproduce depth-dependent overlap. Where the host has no atlas or mesh
pass, describe an analytic crown as a proxy.

## Temporal reprojection

Reproject the previous deformed position with the previous camera. Reject a cut, off-screen UV, a change
between sky and geometry, inconsistent depth or a different material. Test neighboring depths individually
before interpolating valid history. Clamp accepted history to the current neighborhood. For a flat reflection,
test a virtual point along the viewing ray extended by the reflected path length. Reject that approximation
on curved surfaces. Reset on a camera cut or a change to the buffer layout.

Compare luminance only on mutually visible pixels. Show rejected history separately so newly exposed areas
do not count as shimmer. Test a fixed camera, a sideways move, wind alone, an occluder and a cut. Replay the
same steps on both backends. A previous frame sampled at the same screen pixel can belong to another tree.
`
