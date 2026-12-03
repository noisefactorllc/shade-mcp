// A renderer module for runDslProgram's in-page callback, run in Node by the
// readback-order tests. The test installs the renderer it wants on globalThis
// before each run.
export class CanvasRenderer {
  constructor(options) {
    return globalThis.__shadeFakeDslRenderer(options)
  }
}

export function compile(dsl) {
  return globalThis.__shadeFakeDslCompile(dsl)
}
