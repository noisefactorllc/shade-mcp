/**
 * FSM State-Specific Knowledge Bundles
 *
 * Each bundle contains ONLY what that state needs to be an expert.
 * Composed from the content modules via template literal interpolation.
 *
 * Ported from shade's server/shader-knowledge/index.js (lines 57-370)
 */

import { DSL_CRITICAL_RULES, DSL_SCAFFOLDING_PATTERNS, DSL_REFERENCE } from './dsl-knowledge.js'
import { DSL_EXEMPLAR_PATTERNS } from './dsl-exemplars.js'
import { EFFECT_CATALOG } from './effect-catalog.js'
import {
  EFFECT_DEFINITION_REFERENCE,
  EFFECT_DEFINITION_DEEP,
  EFFECT_ANATOMY_KNOWLEDGE,
  REQUIRED_PATTERNS,
} from './effect-definition.js'
import { GLSL_REFERENCE, GLSL_RECIPES } from './glsl-reference.js'
import { AGENT_WORKFLOW_KNOWLEDGE, COMPACT_SHADER_KNOWLEDGE } from './workflow-knowledge.js'

// ═══════════════════════════════════════════════════════════════════════════
// FSM STATE-SPECIFIC KNOWLEDGE BUNDLES
// Each bundle contains ONLY what that state needs to be an expert
// ═══════════════════════════════════════════════════════════════════════════

/**
 * RESEARCH state knowledge
 * Expert in: Finding templates, understanding effect capabilities
 * Uses: Effect catalog, search/analyze tools, search_shader_knowledge for docs
 */
export const RESEARCH_KNOWLEDGE = `
## RESEARCH PHASE EXPERTISE
Find templates. Determine what the effects can do.

**USE search_shader_knowledge** when you need to understand DSL syntax, effect patterns, or GLSL techniques.
Query: "how to structure a filter effect", "noise function patterns", etc.

${EFFECT_CATALOG}

${COMPACT_SHADER_KNOWLEDGE}
`

/**
 * PLAN state knowledge
 * Expert in: DSL language, Effect Definition format, prescribing uniforms
 * Creates: definition.js structure, shader directives for GENERATE
 */
export const PLAN_KNOWLEDGE = `
## PLAN PHASE EXPERTISE
You create the effect specification. You are an expert in DSL and Effect Definition format.
Do NOT write GLSL shader code. Specify what the GENERATE phase should implement.

${DSL_CRITICAL_RULES}

${DSL_SCAFFOLDING_PATTERNS}

${DSL_REFERENCE}

${EFFECT_DEFINITION_REFERENCE}

${EFFECT_DEFINITION_DEEP}

### Your Output: Effect Specification JSON
{
  "effectName": "camelCaseName",
  "namespace": "synth|filter|points|render|mixer",
  "templateEffectId": "namespace/effectName or null",
  "definitionSpec": {
    "globals": { /* uniform definitions */ }
  },
  "shaderDirectives": {
    "technique": "noise|fractal|voronoi|geometric|flow",
    "colorStrategy": "palette|hsv-rotation|grayscale",
    "animationApproach": "What changes locally, how the change propagates, what stays fixed and how the loop closes",
    "uniformUsage": { "uniformName": "How to use in shader" }
  },
  "dslProgram": "search namespace\\neffectName().write(o0)\\nrender(o0)"
}
`

/**
 * GENERATE state knowledge
 * Expert in: GLSL shader syntax, uniform wiring, shader algorithms
 * Creates: Actual .glsl shader code, wires uniforms correctly
 */
export const GENERATE_KNOWLEDGE = `
## GENERATE PHASE EXPERTISE
You implement the shader code. You are an expert in GLSL and uniform wiring.
You follow the specification from the PLAN phase exactly.

${GLSL_REFERENCE}

${GLSL_RECIPES}

${REQUIRED_PATTERNS}

### Uniform Wiring Rules
1. You MUST declare every uniform from definition.js in GLSL.
2. Types must match: float\u2192float, int\u2192int, boolean\u2192bool, vec2\u2192vec2, vec3\u2192vec3, vec4\u2192vec4
3. Standard uniforms (always available): time, resolution
4. For filters, declare \`uniform sampler2D inputTex;\`.

Follow the periodic motion and seam checks in the GLSL reference above. Before coding a collection,
compare the primary motion of each entry. Change the underlying action when two read alike.
`

/**
 * VALIDATE state knowledge
 * Expert in: Package validation, uniform consistency, DSL correctness
 * Packaging manager role - ensures everything is wired correctly
 */
export const VALIDATE_KNOWLEDGE = `
## VALIDATE PHASE EXPERTISE
Check that the effect package is complete and correct.

### Validation Checklist
1. Check that GLSL declares all uniforms from definition.js.
2. Check that definition.js globals include all GLSL uniforms.
3. Check that the DSL program uses the correct scaffolding pattern for the effect type.
4. Check the rendered motion with a fixed camera. Compare value and velocity on both sides of the seam.
5. Check that filter effects chain from a generator.
6. Check that mixer effects have a tex: read(surface) parameter.
`

/**
 * FIX states knowledge (DIAGNOSE, RESEARCH_FIX, PLAN_FIX, APPLY_FIX)
 * Expert in: Diagnosing issues, applying targeted fixes
 */
export const FIX_KNOWLEDGE = `
## FIX PHASE EXPERTISE
You diagnose and fix specific issues. Focus on the problem. Do not rebuild the effect from the beginning.

### CRITICAL: "Unknown effect" Error

If compile_dsl returns "Unknown effect: '<name>'":

1. **Did create_effect succeed?** Check the previous tool result.
2. **Does the DSL include 'search user'?** Your effect belongs to the USER namespace.
3. **Does the name match EXACTLY?** Check every character, including letter case.

Use this DSL structure:
\`\`\`
search user
yourEffectName().write(o0)
render(o0)
\`\`\`

### Common Issues and Fixes
- **Unknown effect**: Check DSL has "search user" and name matches create_effect
- isMonochrome: Add color with mix(color1, color2, value) or HSV rotation
- isStatic: Bind a periodic signal to a visible property, delayed by distance or feature identity.
- uniformMismatch: Ensure GLSL declares all definition.js uniforms
- compilationError: Fix GLSL syntax errors

${REQUIRED_PATTERNS}

### Fix Guidelines
- Modify ONLY what's broken
- Don't restructure working code
- Test after each fix with validate_effect
`

// ═══════════════════════════════════════════════════════════════════════════
// DSL JAM STATE-SPECIFIC KNOWLEDGE BUNDLES
// ═══════════════════════════════════════════════════════════════════════════

export const DSL_RESEARCH_KNOWLEDGE = `
## DSL RESEARCH PHASE
Find effects and example programs to compose a DSL program.

${EFFECT_CATALOG}

${DSL_REFERENCE}
`

export const DSL_PLAN_KNOWLEDGE = `
## DSL PLAN PHASE
You design the chain architecture for a DSL program.

${DSL_REFERENCE}

${DSL_SCAFFOLDING_PATTERNS}

${DSL_EXEMPLAR_PATTERNS}
`

export const DSL_GENERATE_KNOWLEDGE = `
## DSL GENERATE PHASE
You emit a DSL program string from the plan.

${DSL_CRITICAL_RULES}

${DSL_SCAFFOLDING_PATTERNS}

${DSL_EXEMPLAR_PATTERNS}
`

export const DSL_FIX_KNOWLEDGE = `
## DSL FIX PHASE
You fix issues with a DSL program.

${DSL_CRITICAL_RULES}

${DSL_SCAFFOLDING_PATTERNS}
`

// ═══════════════════════════════════════════════════════════════════════════

/**
 * Full knowledge base - USE SPARINGLY
 * Only for edge cases requiring complete context
 */
export const FULL_SHADER_KNOWLEDGE = `
${AGENT_WORKFLOW_KNOWLEDGE}

${DSL_CRITICAL_RULES}

${DSL_SCAFFOLDING_PATTERNS}

${DSL_REFERENCE}

${EFFECT_CATALOG}

${EFFECT_DEFINITION_REFERENCE}

${EFFECT_DEFINITION_DEEP}

${GLSL_REFERENCE}

${GLSL_RECIPES}

${EFFECT_ANATOMY_KNOWLEDGE}

${REQUIRED_PATTERNS}
`
