// Real MCP/browser coverage of inline starters against source Noisemaker.
// NOISEMAKER_2X is a Noisemaker 2 checkout that accepts inline starters, and
// NOISEMAKER is a 1.x checkout that rejects them with S005.
// Usage: NOISEMAKER=/path/to/noisemaker NOISEMAKER_2X=/path/to/noisemaker-2 node scripts/inline-starter-smoke.mjs
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'

const { NOISEMAKER: noisemaker1, NOISEMAKER_2X: noisemaker2 } = process.env
assert.ok(noisemaker1 && noisemaker2, 'Set NOISEMAKER and NOISEMAKER_2X to source checkouts')

function startMcp(root) {
  const server = spawn('node', ['dist/index.js'], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: {
      ...process.env,
      SHADE_PROJECT_ROOT: root,
      SHADE_VIEWER_ROOT: root,
      SHADE_DSL_RENDERER_MODULE: '/shaders/src/index.js',
      SHADE_DSL_ASSETS_BASE: '/shaders',
      SHADE_DSL_USE_BUNDLES: 'false',
      SHADE_HEADLESS: '1',
    },
  })
  let nextId = 0, buffer = ''
  const pending = new Map()
  server.stdout.on('data', chunk => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 1)
      try {
        const message = JSON.parse(line)
        pending.get(message.id)?.(message)
      } catch { /* Non-protocol stdout. */ }
    }
  })
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = ++nextId
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)) }, 180000)
    pending.set(id, message => { clearTimeout(timer); pending.delete(id); resolve(message) })
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
  return { server, rpc }
}

async function initialize(client) {
  const reply = await client.rpc('initialize', {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'inline-starter-smoke', version: '0' },
  })
  assert.ok(reply.result?.serverInfo, JSON.stringify(reply))
  client.server.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
}

async function call(client, name, args) {
  const reply = await client.rpc('tools/call', { name, arguments: args })
  assert.ok(reply.result, JSON.stringify(reply.error || reply))
  return { isError: reply.result.isError === true, payload: JSON.parse(reply.result.content[0].text) }
}

function diagnosticsOf(payload) {
  try { return JSON.parse(payload.error ?? 'null')?.diagnostics ?? [] } catch { return [] }
}

const INLINE_2D = 'search synth\nnoise(seed: 1).cellularAutomata(_id: "ca").write(o0)\nrender(o0)'
const INLINE_3D = 'search synth, synth3d, render\nnoise(seed: 1).cellularAutomata3d(_id: "ca3d", volumeSize: x32).render3d().write(o0)\nrender(o0)'
const INLINE_SEEDED = 'search synth\nseed 42\nnoise(seed: 1, scaleX: rand(1, 100)).cellularAutomata(_id: "ca").write(o0)\nrender(o0)'
const INLINE_NO_INPUT = 'search synth\nnoise(seed: 1).noise(seed: 2).write(o0)\nrender(o0)'
const INLINE_SHADERS_1 = 'search synth\nshaders 1\nnoise(seed: 1).cellularAutomata().write(o0)\nrender(o0)'
const FIRST_POS_1X = 'search synth\nnoise(seed: 1).write(o0)\nrender(o0)'

let client
try {
  // 2.x engine: accepts inline starters with a matching declared input.
  client = startMcp(noisemaker2)
  await initialize(client)

  const res2d = await call(client, 'runDslProgram', {
    dsl: INLINE_2D, backend: 'webgl2', frames: [1], warmup_frames: 2,
    resolution: [64, 64], cell_resolution: [32, 32],
  })
  assert.equal(res2d.isError, false, JSON.stringify(res2d))
  assert.equal(res2d.payload.status, 'ok', JSON.stringify(res2d.payload))
  assert.deepEqual(res2d.payload.surfaces, ['o0'])
  assert.equal(res2d.payload.metrics.is_all_zero, false, JSON.stringify(res2d.payload.metrics))
  assert.ok(res2d.payload.metrics.unique_sampled_colors > 1, JSON.stringify(res2d.payload.metrics))
  console.log('inline-starter: PASS 2.x runDslProgram accepts and renders 2D inline starter')

  const res3d = await call(client, 'runDslProgram', {
    dsl: INLINE_3D, backend: 'webgl2', frames: [1], warmup_frames: 0,
    resolution: [64, 64], cell_resolution: [32, 32],
  })
  assert.equal(res3d.isError, false, JSON.stringify(res3d))
  assert.equal(res3d.payload.status, 'ok', JSON.stringify(res3d.payload))
  assert.deepEqual(res3d.payload.surfaces, ['o0'])
  assert.equal(res3d.payload.metrics.is_all_zero, false, JSON.stringify(res3d.payload.metrics))
  assert.ok(res3d.payload.metrics.unique_sampled_colors > 1, JSON.stringify(res3d.payload.metrics))
  console.log('inline-starter: PASS 2.x runDslProgram accepts and renders 3D inline starter')

  const replaceInline = await call(client, 'runDslProgram', {
    dsl: INLINE_NO_INPUT, backend: 'webgl2', frames: [1], warmup_frames: 0,
    resolution: [32, 32], cell_resolution: [32, 32],
  })
  assert.equal(replaceInline.isError, false, JSON.stringify(replaceInline))
  assert.equal(replaceInline.payload.status, 'ok', JSON.stringify(replaceInline.payload))
  assert.equal(replaceInline.payload.metrics.is_all_zero, false, JSON.stringify(replaceInline.payload.metrics))
  console.log('inline-starter: PASS 2.x runDslProgram accepts an inline starter with no unset input (replaces chain image)')

  const legacyPragma = await call(client, 'runDslProgram', {
    dsl: INLINE_SHADERS_1, backend: 'webgl2', frames: [1], warmup_frames: 0,
    resolution: [32, 32], cell_resolution: [32, 32],
  })
  assert.equal(legacyPragma.isError, true, JSON.stringify(legacyPragma))
  assert.equal(legacyPragma.payload.status, 'error', JSON.stringify(legacyPragma.payload))
  assert.ok(diagnosticsOf(legacyPragma.payload).some(d => d.code === 'S005'), JSON.stringify(legacyPragma.payload))
  console.log('inline-starter: PASS 2.x runDslProgram rejects an inline starter under shaders 1 (S005)')

  const set = await call(client, 'setProgramSeed', { dsl: INLINE_SEEDED, seed: 7 })
  assert.equal(set.isError, false, JSON.stringify(set))
  assert.equal(set.payload.status, 'ok', JSON.stringify(set.payload))
  assert.equal(set.payload.seed, 7)
  assert.match(set.payload.dsl, /\.cellularAutomata\(_id:\s*"ca"\)/, set.payload.dsl)
  const reseeded = await call(client, 'reseedProgram', { dsl: set.payload.dsl })
  assert.equal(reseeded.isError, false, JSON.stringify(reseeded))
  assert.equal(reseeded.payload.status, 'ok', JSON.stringify(reseeded.payload))
  assert.notEqual(reseeded.payload.seed, 7)
  assert.match(reseeded.payload.dsl, /\.cellularAutomata\(_id:\s*"ca"\)/, reseeded.payload.dsl)
  console.log('inline-starter: PASS 2.x seed tools accept and preserve inline starters and _id:')
  client.server.kill()

  // 1.x engine: rejects inline starters with S005 while keeping first-position starters working.
  client = startMcp(noisemaker1)
  await initialize(client)

  const rejected1x = await call(client, 'runDslProgram', {
    dsl: 'search synth\nnoise(seed: 1).cellularAutomata().write(o0)\nrender(o0)',
    backend: 'webgl2', frames: [1], warmup_frames: 0,
    resolution: [32, 32], cell_resolution: [32, 32],
  })
  assert.equal(rejected1x.isError, true, JSON.stringify(rejected1x))
  assert.equal(rejected1x.payload.status, 'error', JSON.stringify(rejected1x.payload))
  assert.ok(diagnosticsOf(rejected1x.payload).some(d => d.code === 'S005'), JSON.stringify(rejected1x.payload))
  console.log('inline-starter: PASS 1.x runDslProgram rejects an inline starter with S005')

  const ok1x = await call(client, 'runDslProgram', {
    dsl: FIRST_POS_1X, backend: 'webgl2', frames: [1], warmup_frames: 0,
    resolution: [32, 32], cell_resolution: [32, 32],
  })
  assert.equal(ok1x.isError, false, JSON.stringify(ok1x))
  assert.equal(ok1x.payload.status, 'ok', JSON.stringify(ok1x.payload))
  assert.equal(ok1x.payload.metrics.is_all_zero, false, JSON.stringify(ok1x.payload.metrics))
  console.log('inline-starter: PASS 1.x runDslProgram keeps first-position starters working')
} finally {
  client?.server.kill()
}
