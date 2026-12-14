import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { BrowserSession } from '../harness/browser-session.js'
import { DEFAULT_GLOBALS, type ViewerGlobals } from '../harness/types.js'
import { renderEffectFrame } from '../tools/browser/render.js'
import { testPixelParity } from '../tools/browser/parity.js'
import { runDslProgram } from '../tools/browser/dsl.js'
import { resetBrowserQueue } from '../harness/browser-queue.js'
import { getRefCount, releaseServer } from '../harness/server-manager.js'

// A backend can declare the row order of the buffer its readPixels(textureId)
// returns, as `backend.readbackOrder`:
// - 'top-down': row 0 is the top of the image. The harness does not flip it.
// - 'bottom-up': row 0 is the bottom of the image. The harness flips it.
// - absent, or any other value: the harness keeps its 1.x rule. It flips a
//   backend with no `gl` (the WebGPU reader returns the stored rows) and keeps
//   a backend with `gl` (the WebGL2 reader returns rows top-down).
// A raw default-framebuffer gl.readPixels is always bottom-up, whatever the
// backend declares. These tests run each capture's serialized callback in
// Node against WebGPU-shaped fakes, with an image whose top row differs from
// the rest, so a missed or an extra flip moves the top row.

const WIDTH = 4
const HEIGHT = 3
const TOP: [number, number, number] = [10, 20, 30]
const REST: [number, number, number] = [200, 100, 50]

type RowOrder = 'top-down' | 'bottom-up'

// The image's bytes with its rows in the given order.
function imageBytes(order: RowOrder): Uint8Array {
  const data = new Uint8Array(WIDTH * HEIGHT * 4)
  for (let y = 0; y < HEIGHT; y++) {
    const imageRow = order === 'top-down' ? y : HEIGHT - 1 - y
    const color = imageRow === 0 ? TOP : REST
    for (let x = 0; x < WIDTH; x++) data.set([...color, 255], (y * WIDTH + x) * 4)
  }
  return data
}

const SCREEN = Array.from(imageBytes('top-down'))

function makeSession(backend: 'webgl2' | 'webgpu'): BrowserSession {
  const session = new BrowserSession({ backend, timeoutMs: 2000, globals: DEFAULT_GLOBALS })
  session.page = {
    setViewportSize: async () => {},
    waitForFunction: async () => {},
    evaluate: async (fn: (arg: any) => any, arg: any) => fn(arg),
  } as any
  return session
}

let saved: Record<string, any> = {}
const GLOBAL_NAMES = ['window', 'document', 'requestAnimationFrame', 'ImageData', '__shadeFakeDslRenderer', '__shadeFakeDslCompile']

beforeEach(() => {
  resetBrowserQueue()
  saved = Object.fromEntries(GLOBAL_NAMES.map(name => [name, (globalThis as any)[name]]))
})

afterEach(() => {
  for (const name of GLOBAL_NAMES) (globalThis as any)[name] = saved[name]
  while (getRefCount() > 0) releaseServer()
})

interface BackendShape {
  // Row order of the bytes readPixels returns.
  rows: RowOrder
  // The declaration, or undefined for none.
  readbackOrder?: string
  // Whether the backend has a WebGL context.
  gl: boolean
}

// renderEffectFrame's viewer, after the fake viewer in render-readback.test.ts.
function installRenderViewer(globals: ViewerGlobals, shape: BackendShape, options: { canvasOnly?: boolean } = {}): void {
  const w: any = {}
  const name = shape.gl ? 'webgl2' : 'webgpu'
  const backend: any = {
    getName: () => name,
    textures: new Map([['global_frame_read', {}]]),
    device: { queue: { onSubmittedWorkDone: async () => {} } },
  }
  if (!options.canvasOnly) backend.readPixels = async () => ({ data: imageBytes(shape.rows), width: WIDTH, height: HEIGHT })
  if (shape.readbackOrder !== undefined) backend.readbackOrder = shape.readbackOrder
  if (shape.gl) {
    // The presented canvas: a raw default-framebuffer read is bottom-up.
    backend.gl = {
      FRAMEBUFFER: 0x8d40,
      bindFramebuffer: () => {},
      readPixels: (_x: number, _y: number, _w: number, _h: number, _f: number, _t: number, out: Uint8Array) => out.set(imageBytes('bottom-up')),
    }
  }
  w[globals.renderingPipeline] = {
    backend,
    graph: { renderSurface: 'frame', passes: [{ inputs: {} }] },
    setUniform: () => {},
    globalUniforms: {},
  }
  w[globals.canvasRenderer] = { canvas: { width: WIDTH, height: HEIGHT }, render: () => {} }
  w[globals.currentEffect] = { namespace: 'synth', name: 'noise', instance: { globals: {} } }
  w[globals.pipelineGeneration!] = 0
  let frames = 0
  Object.defineProperty(w, globals.frameCount, { configurable: true, get: () => frames })
  w[globals.setPaused] = () => {}
  w[globals.setPausedTime] = () => {}
  ;(globalThis as any).window = w
  ;(globalThis as any).requestAnimationFrame = (cb: () => void) => setTimeout(() => { frames++; cb() }, 0)
  ;(globalThis as any).document = {
    getElementById: (id: string) => id === 'effect-select'
      ? {
          value: 'synth/noise',
          dispatchEvent: (ev: Event) => {
            if (ev.type !== 'change') return
            const pipeline = w[globals.renderingPipeline]
            pipeline.graph = { ...pipeline.graph }
            w[globals.pipelineGeneration!] = (w[globals.pipelineGeneration!] || 0) + 1
          },
        }
      : null,
    __canvases: [] as any[],
    createElement: () => {
      const canvas: any = { width: 0, height: 0, lastImageData: null as any }
      canvas.getContext = () => ({
        createImageData: (cw: number, ch: number) => ({ width: cw, height: ch, data: new Uint8ClampedArray(cw * ch * 4) }),
        putImageData: (img: any) => { canvas.lastImageData = img },
      })
      canvas.toDataURL = () => 'data:image/png;base64,fake'
      ;(globalThis as any).document.__canvases.push(canvas)
      return canvas
    },
  }
}

async function renderCapture(shape: BackendShape, options: { canvasOnly?: boolean } = {}): Promise<number[]> {
  installRenderViewer(DEFAULT_GLOBALS, shape, options)
  const session = makeSession(shape.gl ? 'webgl2' : 'webgpu')
  // The fake viewer has one backend: the switch is a no-op, as in render-readback.test.ts.
  session.setBackend = async () => {}
  const result = await renderEffectFrame(session, 'synth/noise', { warmupFrames: 1, captureImage: true })
  expect(result.error).toBeUndefined()
  expect(result.status).toBe('ok')
  expect(result.frame?.width).toBe(WIDTH)
  expect(result.frame?.height).toBe(HEIGHT)
  const captured = (globalThis as any).document.__canvases.find((c: any) => c.lastImageData)
  return Array.from(captured.lastImageData.data as Uint8ClampedArray)
}

describe('renderEffectFrame follows the backend readback order', () => {
  it('selects the surface published by the last timed draw, including a retry', async () => {
    installRenderViewer(DEFAULT_GLOBALS, { rows: 'top-down', gl: false })
    const session = makeSession('webgpu')
    session.setBackend = async () => {}
    const w = (globalThis as any).window
    const pipeline = w[DEFAULT_GLOBALS.renderingPipeline]
    const reads: string[] = []
    let frame = 0
    w[DEFAULT_GLOBALS.canvasRenderer].render = async () => {
      await new Promise<void>(resolve => setImmediate(resolve))
      pipeline.frameReadTextures = new Map([['frame', 'surface_' + ++frame]])
    }
    const read = pipeline.backend.readPixels
    pipeline.backend.readPixels = async (id: string) => {
      reads.push(id)
      return id === 'surface_3' ? read(id) : null
    }
    const result = await renderEffectFrame(session, 'synth/noise', { time: 0.37, warmupFrames: 0 })
    expect(reads).toEqual(['surface_2', 'global_frame_read', 'surface_3'])
    expect(result.status).toBe('ok')
  })

  it('flips an undeclared WebGPU readback, as in 1.x', async () => {
    expect(await renderCapture({ rows: 'bottom-up', gl: false })).toEqual(SCREEN)
  })

  it('keeps an undeclared WebGL2 readback, as in 1.x', async () => {
    expect(await renderCapture({ rows: 'top-down', gl: true })).toEqual(SCREEN)
  })

  it('keeps the 1.x rule for an unrecognized declaration', async () => {
    expect(await renderCapture({ rows: 'bottom-up', readbackOrder: 'sideways', gl: false })).toEqual(SCREEN)
    expect(await renderCapture({ rows: 'top-down', readbackOrder: 'sideways', gl: true })).toEqual(SCREEN)
  })

  it('flips a readback declared bottom-up, with or without gl', async () => {
    expect(await renderCapture({ rows: 'bottom-up', readbackOrder: 'bottom-up', gl: false })).toEqual(SCREEN)
    expect(await renderCapture({ rows: 'bottom-up', readbackOrder: 'bottom-up', gl: true })).toEqual(SCREEN)
  })

  it('does not flip a WebGPU readback declared top-down', async () => {
    const image = await renderCapture({ rows: 'top-down', readbackOrder: 'top-down', gl: false })
    expect(image.slice(0, 4)).toEqual([...TOP, 255])
    expect(image).toEqual(SCREEN)
  })

  it('still flips the raw default-framebuffer read when the backend declares top-down', async () => {
    expect(await renderCapture({ rows: 'top-down', readbackOrder: 'top-down', gl: true }, { canvasOnly: true })).toEqual(SCREEN)
  })
})

// testPixelParity's viewer, after the stateful viewer in
// stateful-capture.test.ts: a selection and a program rebuild each build a
// fresh pipeline, on the backend the session switched to.
function installParityViewer(globals: ViewerGlobals, legs: { glsl: BackendShape; wgsl: BackendShape }): void {
  const w: any = {}
  const state = { backendKind: 'glsl' as 'glsl' | 'wgsl' }
  const build = () => {
    const shape = legs[state.backendKind]
    const backend: any = {
      getName: () => (state.backendKind === 'wgsl' ? 'WebGPU' : 'WebGL2'),
      textures: new Map<string, any>([['global_frame_read', {}]]),
      device: { queue: { onSubmittedWorkDone: async () => {} } },
      readPixels: async () => ({ data: imageBytes(shape.rows), width: WIDTH, height: HEIGHT }),
    }
    if (shape.readbackOrder !== undefined) backend.readbackOrder = shape.readbackOrder
    if (shape.gl) backend.gl = { bindFramebuffer: () => {}, readPixels: () => {} }
    const pipeline: any = {
      isCompiling: false,
      graph: { passes: [{ name: 'main', inputs: {}, uniforms: {} }], renderSurface: 'frame' },
      globalUniforms: {},
      width: WIDTH,
      height: HEIGHT,
      setUniform: () => {},
      whenAsyncInitsSettled: async () => {},
      backend,
    }
    w[globals.renderingPipeline] = pipeline
    return pipeline
  }
  build()
  w[globals.currentEffect] = { namespace: 'synth', name: 'rows', instance: { globals: {} } }
  w[globals.currentBackend] = () => state.backendKind
  w[globals.pipelineGeneration!] = 0
  w[globals.setPaused] = () => {}
  w[globals.setPausedTime] = () => {}
  let frames = 0
  w[globals.canvasRenderer] = {
    canvas: { width: WIDTH, height: HEIGHT },
    loopDuration: 10,
    get frameCount() { return frames },
    currentDsl: 'search synth\n\nrows().write(o0)\nrender(o0)',
    get pipeline() { return w[globals.renderingPipeline] },
    render: () => { frames++ },
    dispose: async () => { w[globals.renderingPipeline] = null },
    compile: async () => { frames = 0; return build() },
    switchBackend: async (b: 'glsl' | 'wgsl') => { state.backendKind = b },
    updateTextureFromSource: () => ({ width: 1, height: 1 }),
  }
  const selectEl: any = {
    value: '',
    dispatchEvent(ev: Event) {
      if (ev.type !== 'change') return
      setTimeout(() => {
        build()
        w[globals.pipelineGeneration!] = (w[globals.pipelineGeneration!] || 0) + 1
      }, 5)
    },
  }
  ;(globalThis as any).window = w
  ;(globalThis as any).document = {
    getElementById: (id: string) => (id === 'effect-select' ? selectEl : id === 'status' ? { textContent: '' } : null),
    querySelector: () => null,
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
  }
}

async function parity(legs: { glsl: BackendShape; wgsl: BackendShape }) {
  installParityViewer(DEFAULT_GLOBALS, legs)
  return testPixelParity(makeSession('webgl2'), 'synth/rows', { seed: 1 })
}

describe('testPixelParity follows each backend readback order', () => {
  it('flips the undeclared WebGPU leg, as in 1.x', async () => {
    const result = await parity({ glsl: { rows: 'top-down', gl: true }, wgsl: { rows: 'bottom-up', gl: false } })
    expect(result.status).toBe('ok')
    expect(result.maxDiff).toBe(0)
    expect(result.yFlipDetected).toBe(false)
  })

  it('flips a leg declared bottom-up', async () => {
    const result = await parity({
      glsl: { rows: 'top-down', readbackOrder: 'top-down', gl: true },
      wgsl: { rows: 'bottom-up', readbackOrder: 'bottom-up', gl: false },
    })
    expect(result.status).toBe('ok')
    expect(result.maxDiff).toBe(0)
    expect(result.yFlipDetected).toBe(false)
  })

  it('flips neither leg when both declare top-down', async () => {
    const result = await parity({
      glsl: { rows: 'top-down', readbackOrder: 'top-down', gl: true },
      wgsl: { rows: 'top-down', readbackOrder: 'top-down', gl: false },
    })
    expect(result.status).toBe('ok')
    expect(result.maxDiff).toBe(0)
    expect(result.yFlipDetected).toBe(false)
  })
})

// runDslProgram imports its renderer inside the serialized callback. The fake
// session points that import at a fixture module, which builds the renderer
// below; the canvas, 2D context and ImageData are minimal stubs.
const FAKE_RENDERER = pathToFileURL(fileURLToPath(new URL('./fixtures/fake-dsl-renderer.mjs', import.meta.url))).href

async function dslCapture(backendName: 'webgl2' | 'webgpu', shape: BackendShape): Promise<number[][]> {
  const putImages: number[][] = []
  ;(globalThis as any).ImageData = class {
    constructor(public data: Uint8ClampedArray, public width: number, public height: number) {}
  }
  const canvas = () => ({
    width: 0,
    height: 0,
    remove: () => {},
    toDataURL: () => 'data:image/png;base64,AAAA',
    getContext: () => ({
      fillRect: () => {},
      fillText: () => {},
      drawImage: () => {},
      putImageData: (image: any) => { putImages.push(Array.from(image.data as Uint8ClampedArray)) },
    }),
  })
  ;(globalThis as any).document = { createElement: canvas, body: { appendChild: () => {} } }
  ;(globalThis as any).__shadeFakeDslCompile = () => ({ plans: [], render: 'o0' })
  ;(globalThis as any).__shadeFakeDslRenderer = () => {
    const backend: any = {
      getName: () => backendName,
      device: { queue: { onSubmittedWorkDone: async () => {} } },
      readPixels: async () => ({ data: imageBytes(shape.rows), width: WIDTH, height: HEIGHT }),
    }
    if (shape.readbackOrder !== undefined) backend.readbackOrder = shape.readbackOrder
    if (shape.gl) backend.gl = {}
    const renderer: any = {
      frameCount: 0,
      pipeline: { backend, graph: { renderSurface: 'o0' }, surfaces: new Map([['o0', { read: 'tex_o0' }]]) },
      loadManifest: async () => ({}),
      loadEffects: async () => {},
      compile: async () => {},
      stop: () => {},
      render: async () => { renderer.frameCount++ },
      dispose: async () => {},
    }
    return renderer
  }
  const session = {
    backend: backendName,
    timeoutMs: 2000,
    page: { evaluate: async (fn: (arg: any) => any, arg: any) => fn({ ...arg, rendererModule: FAKE_RENDERER }) },
    runWithConsoleCapture: (fn: () => Promise<unknown>) => fn(),
  } as unknown as BrowserSession
  const result = await runDslProgram(session, 'rows().write(o0)\nrender(o0)', {
    warmupFrames: 0, frames: [1], resolution: [WIDTH, HEIGHT], cellResolution: [WIDTH, HEIGHT],
  })
  expect(result.status).toBe('ok')
  expect(result.surfaces).toEqual(['o0'])
  return putImages
}

describe('runDslProgram follows the backend readback order', () => {
  it('flips an undeclared WebGPU readback, as in 1.x', async () => {
    expect(await dslCapture('webgpu', { rows: 'bottom-up', gl: false })).toEqual([SCREEN])
  })

  it('keeps an undeclared WebGL2 readback, as in 1.x', async () => {
    expect(await dslCapture('webgl2', { rows: 'top-down', gl: true })).toEqual([SCREEN])
  })

  it('flips a readback declared bottom-up, with or without gl', async () => {
    expect(await dslCapture('webgpu', { rows: 'bottom-up', readbackOrder: 'bottom-up', gl: false })).toEqual([SCREEN])
    expect(await dslCapture('webgl2', { rows: 'bottom-up', readbackOrder: 'bottom-up', gl: true })).toEqual([SCREEN])
  })

  it('does not flip a WebGPU readback declared top-down', async () => {
    const [image] = await dslCapture('webgpu', { rows: 'top-down', readbackOrder: 'top-down', gl: false })
    expect(image.slice(0, 4)).toEqual([...TOP, 255])
    expect(image).toEqual(SCREEN)
  })
})
