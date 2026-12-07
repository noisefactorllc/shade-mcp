import { afterEach, describe, expect, it, vi } from 'vitest'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runDslProgram } from '../tools/browser/dsl.js'
import { DSL_CRITICAL_RULES, DSL_SCAFFOLDING_PATTERNS } from '../knowledge/dsl-knowledge.js'
import type { BrowserSession } from '../harness/browser-session.js'

const FAKE_RENDERER = pathToFileURL(fileURLToPath(new URL('./fixtures/fake-dsl-renderer.mjs', import.meta.url))).href

describe('runDslProgram batch inputs', () => {
  afterEach(() => vi.unstubAllEnvs())
  const session = {
    backend: 'webgl2',
    runWithConsoleCapture: () => { throw new Error('renderer opened') },
  } as unknown as BrowserSession

  it('rejects unsorted capture frames before opening the renderer', async () => {
    await expect(runDslProgram(session, 'noise().write(o0)', { frames: [120, 1] }))
      .rejects.toThrow('Capture frames must be strictly increasing')
  })

  it('rejects traversal and oversized authored selections before opening the renderer', async () => {
    await expect(runDslProgram(session, 'noise().write(o0)', { effects: '../outside' }))
      .rejects.toThrow(/Invalid.*effect/)
    await expect(runDslProgram(session, 'noise().write(o0)', { effects: Array(17).fill('user/one').join(',') }))
      .rejects.toThrow(/16/)
  })

  it('bounds the contact-sheet allocation before opening the renderer', async () => {
    await expect(runDslProgram(session, 'noise().write(o0)', {
      frames: [1, 2, 3], cellResolution: [1920, 1080],
    })).rejects.toThrow('Contact sheet exceeds the 4 million pixel limit')
  })

  it('passes the separate Portable DSL runtime to the fresh browser page', async () => {
    vi.stubEnv('SHADE_DSL_RENDERER_MODULE', 'https://shaders.noisedeck.app/1/noisemaker-shaders-core.esm.js')
    vi.stubEnv('SHADE_DSL_ASSETS_BASE', 'https://shaders.noisedeck.app/1')
    vi.stubEnv('SHADE_DSL_USE_BUNDLES', 'true')
    let browserInput: any
    const portableSession = {
      backend: 'webgl2', timeoutMs: 100,
      page: { evaluate: async (_fn: unknown, input: unknown) => {
        browserInput = input
        return { status: 'error', error: 'fixture stopped before browser render' }
      } },
      runWithConsoleCapture: (fn: () => Promise<unknown>) => fn(),
    } as unknown as BrowserSession
    await runDslProgram(portableSession, 'noise().write(o0)', { frames: [1], resolution: [16, 16] })
    expect(browserInput.rendererModule).toBe('https://shaders.noisedeck.app/1/noisemaker-shaders-core.esm.js')
    expect(browserInput.assetsBase).toBe('https://shaders.noisedeck.app/1')
    expect(browserInput.useBundles).toBe(true)
  })
})

describe('runDslProgram inline starter handling', () => {
  let originalDocument: any
  let originalImageData: any
  const inlineDsl = 'search synth\nnoise().cellularAutomata(_id: "ca").write(o0)\nrender(o0)'

  afterEach(() => {
    ;(globalThis as any).document = originalDocument
    ;(globalThis as any).ImageData = originalImageData
    delete (globalThis as any).__shadeFakeDslRenderer
    delete (globalThis as any).__shadeFakeDslCompile
  })

  function installDomStubs() {
    originalDocument = (globalThis as any).document
    originalImageData = (globalThis as any).ImageData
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
        putImageData: () => {},
      }),
    })
    ;(globalThis as any).document = { createElement: canvas, body: { appendChild: () => {} } }
  }

  function fakeSession(): BrowserSession {
    return {
      backend: 'webgl2',
      timeoutMs: 2000,
      page: { evaluate: async (fn: (arg: any) => any, arg: any) => fn({ ...arg, rendererModule: FAKE_RENDERER }) },
      runWithConsoleCapture: (fn: () => Promise<unknown>) => fn(),
    } as unknown as BrowserSession
  }

  it('accepts a starter after position 0 when the configured engine accepts it', async () => {
    installDomStubs()
    let compiledDsl = ''
    ;(globalThis as any).__shadeFakeDslCompile = () => ({
      plans: [{ write: { kind: 'output', name: 'o0' }, chain: [{ op: 'synth.noise' }, { op: 'synth.cellularAutomata' }] }],
      render: 'o0',
    })
    ;(globalThis as any).__shadeFakeDslRenderer = () => {
      const renderer: any = {
        frameCount: 0,
        pipeline: {
          backend: {
            getName: () => 'WebGL2',
            gl: {},
            readPixels: async () => ({ data: new Uint8Array([255, 128, 64, 255]), width: 1, height: 1 }),
          },
          graph: { renderSurface: 'o0' },
          surfaces: new Map([['o0', { read: 'tex_o0' }]]),
        },
        loadManifest: async () => ({ 'synth/noise': {}, 'synth/cellularAutomata': {} }),
        loadEffects: async () => {},
        compile: async (dsl: string) => { compiledDsl = dsl },
        stop: () => {},
        render: async () => { renderer.frameCount++ },
        dispose: async () => {},
      }
      return renderer
    }

    const result = await runDslProgram(fakeSession(), inlineDsl, {
      warmupFrames: 0, frames: [1], resolution: [1, 1], cellResolution: [1, 1],
    })
    expect(compiledDsl).toBe(inlineDsl)
    expect(result.status).toBe('ok')
    expect(result.surfaces).toEqual(['o0'])
    expect(result.captures).toHaveLength(1)
  })

  it('preserves 1.x S005 rejection when the configured engine rejects an inline starter', async () => {
    installDomStubs()
    ;(globalThis as any).__shadeFakeDslCompile = () => ({ plans: [], render: 'o0' })
    ;(globalThis as any).__shadeFakeDslRenderer = () => ({
      loadManifest: async () => ({ 'synth/noise': {}, 'synth/cellularAutomata': {} }),
      loadEffects: async () => {},
      compile: async () => {
        throw {
          code: 'ERR_COMPILATION_FAILED',
          diagnostics: [{ code: 'S005', message: "Illegal chain structure: 'cellularAutomata'", severity: 'error', location: { line: 2, column: 9 } }],
        }
      },
      dispose: async () => {},
    })

    const result = await runDslProgram(fakeSession(), inlineDsl, {
      warmupFrames: 0, frames: [1], resolution: [1, 1], cellResolution: [1, 1],
    })
    expect(result.status).toBe('error')
    expect(JSON.parse(result.error)).toMatchObject({
      code: 'ERR_COMPILATION_FAILED',
      diagnostics: [expect.objectContaining({ code: 'S005' })],
    })
  })

  it('documents both 2.x inline starters and 1.x S005 rejection in DSL knowledge', () => {
    expect(DSL_CRITICAL_RULES).toContain('1.x')
    expect(DSL_CRITICAL_RULES).toContain('shaders 1')
    expect(DSL_CRITICAL_RULES).toContain('inline')
    expect(DSL_SCAFFOLDING_PATTERNS).toContain('inline')
  })
})
