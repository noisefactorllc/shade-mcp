import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { BrowserSession, effectSelectionProblem, requestIdentity } from '../../harness/browser-session.js'
import type { EffectSelectionResult, ParityResult } from '../../harness/types.js'
import { installProgramRebuild } from '../../harness/program-rebuild.js'
import { getConfig } from '../../config.js'
import { resolveEffectIds } from '../resolve-effects.js'
import { toolResult } from '../tool-result.js'

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export const testPixelParitySchema = {
  effect_id: z.string().optional().describe('One effect ID, such as "synth/noise"'),
  effects: z.string().optional().describe('Comma-separated effect IDs'),
  epsilon: z.number().optional().default(1).describe('Allowed per-channel difference (0-255)'),
  seed: z.number().optional().default(42).describe('Random seed for reproducible noise'),
}

// Frames each backend renders before its capture: a fixed sequence at the
// loop's 60 fps steps from time 0, the same on both backends. A freshly built
// program needs a few frames before a read returns a complete frame, and a
// feedback, temporal or simulation effect draws each frame from the frames
// before it, so both legs must render the same frames at the same times. The
// live loop cannot provide that: the number of frames it draws, and their
// times, depend on the wall clock.
export const PARITY_FRAMES = 8

// Stop the live loop before the effect is selected, and give the page the
// program rebuild (installProgramRebuild) before the selection uploads its
// media and text inputs, so the rebuild can upload them again.
async function prepareLeg(session: BrowserSession): Promise<void> {
  await session.page!.evaluate((globals: any) => {
    const w = window as any
    if (w[globals.setPaused]) w[globals.setPaused](true)
  }, session.globals)
  await session.page!.evaluate(installProgramRebuild, { globals: session.globals, timeout: session.timeoutMs })
}

// Capture the rendered frame by reading the OFFSCREEN render surface that
// pipeline.render() presents (the half recorded in `frameReadTextures`, then
// `global_<renderSurface>_read`, falling back to the last node output). Reading the offscreen texture — not the canvas / default
// framebuffer — is the key reliability fix: when paused/headless the WebGL2
// present blit to the canvas does not commit, so canvas readback (gl.readPixels
// OR drawImage) returns a blank/partial buffer, while the offscreen surface
// holds the true render. WebGPU readback is bottom-up, so
// its rows are flipped to top-down to match WebGL2 (which flips internally) —
// both end up in screen orientation, the same normalization the old canvas
// capture used, keeping the comparison + Y-flip detector below valid.
//
// The capture starts from a reset state: after the selection, the renderer
// rebuilds the program into a fresh pipeline (installProgramRebuild), with no
// frame history and no feedback, temporal or persistent texture contents, and
// with the page's parameter values and uploaded inputs. A paused selection
// alone is not a reset: the noisemaker demo renders a frame for each control
// it builds while paused, and on WebGPU some of those run before the programs
// finish compiling. Then it renders PARITY_FRAMES frames at fixed times and
// reads the last one. A renderer that cannot rebuild its program is captured
// from the pipeline the selection built, and the result says so.
async function captureSurface(
  session: BrowserSession,
  seed: number,
  frames: number,
): Promise<{ data: number[]; width: number; height: number; stateReset: boolean } | null> {
  return await session.page!.evaluate(async ({ globals, seed, frames }) => {
    const w = window as any
    if (w[globals.setPaused]) w[globals.setPaused](true)
    const r = w[globals.canvasRenderer]
    if (!r) return null
    // A page can finish setting up a selection after it reports the build
    // (the noisemaker demo draws a text input 50 ms later). Give it the six
    // animation frames the live warm-up used to give, without rendering: the
    // loop is paused.
    await new Promise<void>((resolve) => {
      const nextFrame = typeof w.requestAnimationFrame === 'function'
        ? (cb: () => void) => w.requestAnimationFrame(cb)
        : (cb: () => void) => setTimeout(cb, 16)
      let left = 6
      const tick = () => { if (--left <= 0) resolve(); else nextFrame(tick) }
      nextFrame(tick)
    })
    const stateReset = typeof w.__shadeRebuildProgram === 'function' ? await w.__shadeRebuildProgram() : false
    if (w[globals.setPausedTime]) w[globals.setPausedTime](0)
    const p = w[globals.renderingPipeline]
    if (!p) return null
    if (p.globalUniforms) p.globalUniforms.seed = seed
    for (const pass of (p.graph?.passes || [])) if (pass.uniforms) pass.uniforms.seed = seed
    const b = p.backend
    if (!b || !b.readPixels || !b.textures) return null
    const surf = p.graph?.renderSurface
    if (!surf) return null

    const readSurface = async () => {
      // Prefer the half of the surface's ping-pong pair the last frame
      // presented (frameReadTextures); a fixed global_<surface>_read
      // guess can pick the stale half after the swap.
      const candidates: string[] = []
      const frameRead = p.frameReadTextures?.get?.(surf)
      if (frameRead) candidates.push(frameRead)
      candidates.push('global_' + surf + '_read')
      try {
        const nodes: string[] = []
        for (const k of b.textures.keys()) if (/node_\d+_out/.test(k)) nodes.push(k)
        nodes.sort((a: string, c: string) => parseInt(a.match(/node_(\d+)/)![1], 10) - parseInt(c.match(/node_(\d+)/)![1], 10))
        if (nodes.length) candidates.push(nodes[nodes.length - 1])
      } catch (e) { /* textures map not iterable */ }
      for (const id of candidates) {
        try {
          const px = await b.readPixels(id)
          if (px && px.width && px.height && px.data) return px
        } catch (e) { /* try next candidate */ }
      }
      return null
    }

    // The same frames at the same loop times on both backends.
    const loop = typeof r.loopDuration === 'number' && r.loopDuration > 0 ? r.loopDuration : 10
    for (let i = 0; i < frames; i++) await r.render(i / (60 * loop))
    await b.device?.queue?.onSubmittedWorkDone?.()
    // A read that finds no texture is retried without rendering again, so
    // every capture shows the state after exactly `frames` frames.
    let px: any = null
    for (let attempt = 0; attempt < 6 && !px; attempt++) {
      px = await readSurface()
      if (!px) await new Promise(res => setTimeout(res, 80))
    }
    if (!px) return null

    let data: Uint8Array = px.data
    // b.readbackOrder declares the row order readPixels returns: 'top-down'
    // (row 0 is the image top) or 'bottom-up'. With no recognized declaration,
    // the 1.x rule holds: the WebGL2 reader returns rows top-down, and the
    // WebGPU reader returns them bottom-up.
    const order = b.readbackOrder
    const flip = order === 'top-down' ? false : order === 'bottom-up' ? true : !b.gl
    if (flip) {
      // Flip the bottom-up rows to top-down.
      const flipped = new Uint8Array(px.width * px.height * 4)
      const rowBytes = px.width * 4
      for (let y = 0; y < px.height; y++) {
        flipped.set(data.subarray((px.height - 1 - y) * rowBytes, (px.height - y) * rowBytes), y * rowBytes)
      }
      data = flipped
    }
    return { data: Array.from(data), width: px.width, height: px.height, stateReset }
  }, { globals: session.globals, seed, frames })
}

export async function testPixelParity(
  session: BrowserSession,
  effectId: string,
  options: { epsilon?: number; seed?: number } = {},
): Promise<ParityResult> {
  const epsilon = options.epsilon ?? 1
  const seed = options.seed ?? 42

  // Each leg must confirm the request on the page (issue #34): the backend
  // switch actually takes effect, and the selection completes only when the
  // page finished building this effect after it was selected.
  const parityError = (leg: string, problem: string, backend: string, pageEffectId: string | null, resolution: [number, number]): ParityResult => ({
    status: 'error',
    maxDiff: 0,
    meanDiff: 0,
    mismatchCount: 0,
    mismatchPercent: 0,
    resolution,
    details: `${leg}: ${problem}`,
    ...requestIdentity(effectId, pageEffectId),
    ...(backend !== 'unknown' ? { backend } : {}),
  })
  const legProblem = (selection: EffectSelectionResult, requestedBackend: 'webgl2' | 'webgpu'): string | null =>
    effectSelectionProblem(selection, effectId, requestedBackend)

  // Capture with WebGL2
  try {
    await session.setBackend('webgl2')
  } catch (err) {
    // Bind even this failure to what the page actually holds (issue #34).
    const failed = await session.readPageIdentity()
    return parityError('WebGL2 leg', `Backend switch failed: ${errorMessage(err)}`, failed.backend ?? 'unknown', failed.effectId, [0, 0])
  }
  await prepareLeg(session)
  let leg: EffectSelectionResult = await session.selectEffect(effectId)
  let problem = legProblem(leg, 'webgl2')
  if (problem) return parityError('WebGL2 leg', problem, leg.backend, leg.effectId, [0, 0])
  const glslCapture = await captureSurface(session, seed, PARITY_FRAMES)

  if (!glslCapture) {
    return parityError('WebGL2 leg', 'Failed to capture WebGL2', leg.backend, leg.effectId, [0, 0])
  }
  const glslPixels = glslCapture

  // Switch to WebGPU and capture. Re-select the effect after the backend switch
  // so uniforms re-initialize from effect defaults under the new backend;
  // otherwise WebGL2-side state leaks and we compare drifted uniforms.
  try {
    await session.setBackend('webgpu')
  } catch (err) {
    // Bind even this failure to what the page actually holds (issue #34).
    const failed = await session.readPageIdentity()
    return parityError('WebGPU leg', `Backend switch failed: ${errorMessage(err)}`, failed.backend ?? 'unknown', failed.effectId ?? leg.effectId, [glslPixels.width, glslPixels.height])
  }
  await prepareLeg(session)
  leg = await session.selectEffect(effectId)
  problem = legProblem(leg, 'webgpu')
  if (problem) return parityError('WebGPU leg', problem, leg.backend, leg.effectId, [glslPixels.width, glslPixels.height])
  const wgslCapture = await captureSurface(session, seed, PARITY_FRAMES)

  // Resume
  await session.page!.evaluate((globals) => {
    const w = window as any
    if (w[globals.setPaused]) w[globals.setPaused](false)
  }, session.globals)

  if (!wgslCapture) {
    return parityError('WebGPU leg', 'Failed to capture WebGPU', leg.backend, leg.effectId, [glslPixels.width, glslPixels.height])
  }
  const wgslPixels = wgslCapture
  // Both legs started from a reset state only when both rebuilt their program.
  const stateReset = glslPixels.stateReset && wgslPixels.stateReset

  // Guard against comparing mismatched capture dimensions (would corrupt the
  // per-channel diff and Y-flip loops by indexing past the smaller buffer).
  // The result still reports the final leg's page-confirmed identity (issue
  // #34): every browser result binds to the page.
  if (glslPixels.width !== wgslPixels.width || glslPixels.height !== wgslPixels.height) {
    return {
      status: 'error', maxDiff: 0, meanDiff: 0, mismatchCount: 0, mismatchPercent: 0,
      resolution: [glslPixels.width, glslPixels.height],
      ...requestIdentity(effectId, leg.effectId),
      ...(leg.backend !== 'unknown' ? { backend: leg.backend } : {}),
      details: `Capture size mismatch: glsl ${glslPixels.width}x${glslPixels.height} vs wgsl ${wgslPixels.width}x${wgslPixels.height}`,
    }
  }

  // Compare pixels
  let maxDiff = 0
  let totalDiff = 0
  let mismatchCount = 0
  const totalChannels = glslPixels.data.length

  for (let i = 0; i < totalChannels; i++) {
    const diff = Math.abs(glslPixels.data[i] - wgslPixels.data[i])
    if (diff > maxDiff) maxDiff = diff
    totalDiff += diff
    if (diff > epsilon) mismatchCount++
  }

  const meanDiff = totalDiff / totalChannels
  const mismatchPercent = (mismatchCount / totalChannels) * 100
  const w = glslPixels.width, h = glslPixels.height

  // Solid color detection: check variance for each backend
  function checkSolid(pixels: { data: number[], width: number, height: number }, label: string) {
    const n = pixels.width * pixels.height
    let rS = 0, gS = 0, bS = 0
    for (let i = 0; i < pixels.data.length; i += 4) { rS += pixels.data[i]; gS += pixels.data[i+1]; bS += pixels.data[i+2] }
    const rM = rS/n, gM = gS/n, bM = bS/n
    let rV = 0, gV = 0, bV = 0
    for (let i = 0; i < pixels.data.length; i += 4) {
      rV += (pixels.data[i]-rM)**2; gV += (pixels.data[i+1]-gM)**2; bV += (pixels.data[i+2]-bM)**2
    }
    rV /= n; gV /= n; bV /= n
    const isSolid = rV < 5 && gV < 5 && bV < 5
    return { label, isSolid, variance: [Math.round(rV), Math.round(gV), Math.round(bV)], mean: [Math.round(rM), Math.round(gM), Math.round(bM)] }
  }

  const glslSolid = checkSolid(glslPixels, 'glsl')
  const wgslSolid = checkSolid(wgslPixels, 'wgsl')

  // Y-flip detection.
  //
  // Compare GLSL against a VERTICALLY FLIPPED WGSL using BOTH a continuous
  // metric (mean absolute difference) and the thresholded channel count.
  // The count metric alone (diff > epsilon) is too noisy for noise fields and
  // its old `< mismatchPercent * 0.5` cutoff missed real inversions that also
  // carried minor coord/aspect differences. The MAD ratio is the reliable
  // signal: if flipping WGSL makes the average per-channel difference
  // substantially smaller than the un-flipped comparison, the render is
  // vertically inverted (fully or partially) between the two backends.
  let yFlipMismatch = 0
  let yFlipTotalDiff = 0
  const rowBytes = w * 4
  for (let y = 0; y < h; y++) {
    const glslRow = y
    const wgslFlippedRow = h - 1 - y
    for (let x = 0; x < rowBytes; x++) {
      const diff = Math.abs(glslPixels.data[glslRow * rowBytes + x] - wgslPixels.data[wgslFlippedRow * rowBytes + x])
      yFlipTotalDiff += diff
      if (diff > epsilon) yFlipMismatch++
    }
  }
  const yFlipPercent = (yFlipMismatch / totalChannels) * 100
  const yFlipMeanDiff = yFlipTotalDiff / totalChannels

  // meanDiff = average abs diff of the NORMAL (un-flipped) comparison.
  // Ratio < 1 means flipping improves the match. A real Y-flip drives the
  // flipped MAD far below the normal MAD; uncorrelated noise gives ratio ~1.
  const yFlipRatio = meanDiff > 0 ? yFlipMeanDiff / meanDiff : 1
  const isYFlipped =
    meanDiff > 2 &&                       // there is a real difference to explain
    yFlipMeanDiff < meanDiff &&           // flipping must actually help
    yFlipRatio < 0.7                      // and help substantially (>=30% lower MAD)
  const isCleanYFlip = meanDiff > 2 && yFlipRatio < 0.25

  const issues: string[] = []
  if (glslSolid.isSolid) issues.push(`GLSL SOLID COLOR (mean=${glslSolid.mean})`)
  if (wgslSolid.isSolid) issues.push(`WGSL SOLID COLOR (mean=${wgslSolid.mean})`)
  if (isYFlipped) {
    issues.push(
      `${isCleanYFlip ? 'Y-FLIP' : 'PARTIAL Y-FLIP'} DETECTED ` +
      `(flipped meanDiff=${yFlipMeanDiff.toFixed(2)} vs normal meanDiff=${meanDiff.toFixed(2)}, ` +
      `ratio=${yFlipRatio.toFixed(2)}, flip mismatch=${yFlipPercent.toFixed(1)}% vs normal=${mismatchPercent.toFixed(1)}%)`
    )
  }

  const status = mismatchPercent < 1 ? 'ok' : 'mismatch'

  return {
    status,
    maxDiff,
    meanDiff: Math.round(meanDiff * 100) / 100,
    mismatchCount,
    mismatchPercent: Math.round(mismatchPercent * 100) / 100,
    resolution: [w, h],
    // Page-confirmed identity of the final (WebGPU) leg (issue #34).
    ...requestIdentity(effectId, leg.effectId),
    ...(leg.backend !== 'unknown' ? { backend: leg.backend } : {}),
    glslSolid: glslSolid.isSolid,
    wgslSolid: wgslSolid.isSolid,
    glslVariance: glslSolid.variance,
    wgslVariance: wgslSolid.variance,
    yFlipDetected: isYFlipped,
    yFlipCleanFlip: isCleanYFlip,
    yFlipMismatchPercent: Math.round(yFlipPercent * 100) / 100,
    yFlipMeanDiff: Math.round(yFlipMeanDiff * 100) / 100,
    yFlipRatio: Math.round(yFlipRatio * 1000) / 1000,
    frames: PARITY_FRAMES,
    stateReset,
    issues,
    details: issues.length > 0
      ? issues.join('; ')
      : mismatchPercent < 1
        ? `Pixel parity OK (maxDiff=${maxDiff}, meanDiff=${meanDiff.toFixed(2)})`
        : `Pixel mismatch: ${mismatchPercent.toFixed(1)}% channels differ by >${epsilon}`
  }
}

export function registerTestPixelParity(server: McpServer): void {
  server.tool(
    'testPixelParity',
    'Render with both WebGL2 and WebGPU. Compare the output pixel by pixel within the epsilon tolerance.',
    testPixelParitySchema,
    async (args: any) => {
      const config = getConfig()
      const effectIds = resolveEffectIds(args, config.effectsDir)
      // The verb switches to WebGPU mid-session, so the browser must be able
      // to obtain a WebGPU adapter even though the viewer starts on WebGL2.
      // Without the capability flags a GPU-less host cannot satisfy the second
      // leg and the verb fails closed on every effect.
      const session = new BrowserSession({ backend: 'webgl2', webgpuCapable: true })
      try {
        await session.setup()
        const results = []
        for (const id of effectIds) {
          try {
            // The verb labels its result with the requested id (issue #34).
            results.push(await testPixelParity(session, id, { epsilon: args.epsilon, seed: args.seed }))
          } catch (err) {
            results.push({ effect_id: id, status: 'error', error: err instanceof Error ? err.message : String(err) })
          }
        }
        return toolResult(results.length === 1 ? results[0] : results)
      } finally {
        await session.teardown()
      }
    }
  )
}
