import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { retrieveForAgent, CURATED_KNOWLEDGE } from '../knowledge/index.js'

// retrieveForAgent builds the RAG section of Shade's in-app system prompt. Its
// output must not move when the searchable corpus grows (shader-craft added 36
// documents and new synonyms): a larger corpus changes IDF, which reorders and
// drops curated results.
//
// Document IDs and order come from the curated corpus before shader-craft.
// The hashes cover the complete prompts, including the shared generation
// and repair rules and the revised guidance on spatially delayed animation.
const BASELINE: Array<{
  query: string
  phase: 'generate' | 'fix'
  context: { technique?: string; error?: string }
  ids: string[]
  sha256: string
}> = [
  { query: 'blur the input', phase: 'generate', context: {},
    ids: ['filter-effects', 'noise-techniques', 'sdf-techniques'],
    sha256: 'dc091fce43536d83f03ed5addc7bbc085b1316073af515771365ed65d7ad31e6' },
  { query: 'voronoi cells', phase: 'generate', context: {},
    ids: ['noise-techniques', 'domain-warping'],
    sha256: '66c66a6e966ea4f1ab5452bb01feffcd3615506d694a27de6d468afdae3d5b1a' },
  { query: 'particles flow field', phase: 'generate', context: {},
    ids: ['sdf-techniques', 'compute-shaders', 'glsl-uniforms'],
    sha256: '0cd5dbd92a1e2c3d4a1b3c529a569d9d425bd157f17ce558422d5ebfe83a16e1' },
  { query: 'noise animation', phase: 'generate', context: {},
    ids: ['noise-techniques', 'animation-patterns', 'domain-warping', 'common-errors'],
    sha256: 'edbe380e54e6fa259ebbeac0d3a7e6d54131ca834f74abb5a13a55461ff6a679' },
  { query: 'kaleidoscope mirror symmetry', phase: 'generate', context: {},
    ids: [],
    sha256: 'c38e5d4f7971b17bfba4f8ab33dbba63df58bb590c209c61ee4ac0254231c1e2' },
  { query: 'linear gradient with fog', phase: 'generate', context: {},
    ids: ['color-manipulation', 'common-errors'],
    sha256: '47ac81cc4bd27de8fa6f6da5f6d367a543ed3c7b8d4b9e625b9b83d743770889' },
  { query: 'random hash per cell', phase: 'generate', context: {},
    ids: ['noise-techniques'],
    sha256: 'f50eaf0173be4dd7389dd277496222ff0af2ddfbb2d66887324e15243191d25e' },
  { query: 'water ripple terrain', phase: 'generate', context: {},
    ids: [],
    sha256: 'c38e5d4f7971b17bfba4f8ab33dbba63df58bb590c209c61ee4ac0254231c1e2' },
  { query: 'tonemap glow over volumetric clouds', phase: 'generate', context: {},
    ids: [],
    sha256: 'c38e5d4f7971b17bfba4f8ab33dbba63df58bb590c209c61ee4ac0254231c1e2' },
  { query: 'domain warp', phase: 'generate', context: { technique: 'fbm' },
    ids: ['domain-warping', 'noise-techniques', 'filter-effects'],
    sha256: '6c1c35e46b7f2164bceb93f1049739374bebc2b9ed7a05b1509d87cc01f477fc' },
  { query: 'shader is blank', phase: 'fix', context: { error: 'blank output' },
    ids: ['common-errors', 'dsl-basics', 'filter-effects'],
    sha256: '0db804d1a1f8dbd2e3be429aa88a93e0963235a99d7179c4f4bc3191e73b359e' },
  { query: 'compile error', phase: 'fix', context: { error: 'undeclared identifier' },
    ids: ['common-errors'],
    sha256: 'd42293fdf9a80d2f8a5497053d926f9c8bcc46ac1a76be0f30c1e1565f93e350' },
]

const EXAMPLES_MARKER = '## RELEVANT EXAMPLES & PATTERNS'

// The phase rules carry their own ### headings, so read only the retrieved section.
function retrievedIds(text: string): string[] {
  const byTitle = new Map(CURATED_KNOWLEDGE.map(d => [d.title, d.id]))
  const at = text.indexOf(EXAMPLES_MARKER)
  if (at < 0) return []
  return [...text.slice(at).matchAll(/^### (.+) \(([^()]+)\)$/gm)].map(m => byTitle.get(m[1]) ?? `?${m[1]}`)
}

describe('retrieveForAgent preserves curated rankings and matches reviewed prompts', () => {
  for (const { query, phase, context, ids, sha256 } of BASELINE) {
    it(`"${query}" (${phase}) retrieves the baseline documents in order`, () => {
      const text = retrieveForAgent(query, phase, context)
      expect(retrievedIds(text)).toEqual(ids)
      expect(createHash('sha256').update(text).digest('hex')).toBe(sha256)
    })
  }
})
