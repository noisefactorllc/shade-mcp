/**
 * Innate shader knowledge and critical rules.
 *
 * Extracted from shade's server/shader-knowledge/vector-db/index.js.
 * These constants are injected directly into agent prompts -- they are
 * "always known" rather than retrieved via search.
 */

import { LOOP_GUIDANCE } from './glsl-reference.js'

export const INNATE_SHADER_KNOWLEDGE = `## NOISEMAKER SHADER SYSTEM - INNATE KNOWLEDGE

### CURRENT CAPABILITIES - SINGLE-PASS EFFECTS
Your strongest areas are:
- Procedural noise
- Color palettes
- Animated patterns
- Domain warping
- Kaleidoscope effects
- Fractals
- Basic 3D perspective: grids, tunnels, and starfields
You can try complex raymarching/SDF scenes, but these are not your strongest areas. Results may vary.
NAMESPACE CONSTRAINT: NEVER use the synth3d, filter3d, or points namespaces. These require multi-pass rendering, which the current UI does not support. Use only synth/filter/mixer.
If the user asks for particles or 3D volumes:
1. Explain the namespace limitation.
2. Offer single-pass alternatives.

${LOOP_GUIDANCE}

### Effect requirements
1. **Your effects belong to the USER namespace.** The DSL must be \`search user\\nyourEffect().write(o0)\\nrender(o0)\`
2. **Uniforms must match.** Every uniform in definition.js must have a GLSL declaration. Every GLSL uniform must appear in definition.js. Types: float\u2192float, vec3\u2192vec3, boolean\u2192bool
3. **fragColor is required.** You must set \`out vec4 fragColor\` or output is black.

### GLSL TEMPLATE (ALWAYS USE)
\`\`\`glsl
#version 300 es
precision highp float;
uniform float time;      // 0\u21921 looping
uniform vec2 resolution;
uniform float myUniform; // your customs
out vec4 fragColor;
#define TAU 6.28318530718

void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    float a = TAU * (time - uv.y);
    float crest = 0.5 + 0.5 * sin(a - myUniform * cos(4.0 * uv.x));
    vec3 color = vec3(uv, crest);
    fragColor = vec4(color, 1.0);
}
\`\`\`

### FILTER TEMPLATE (when processing input)
\`\`\`glsl
uniform sampler2D inputTex;
void main() {
    ivec2 sz = textureSize(inputTex, 0);
    vec2 uv = gl_FragCoord.xy / vec2(sz);
    vec4 c = texture(inputTex, uv);
    fragColor = c;
}
\`\`\`

### NOISE FUNCTIONS (copy exactly)
\`\`\`glsl
float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p) {
    vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float fbm(vec2 p, int oct) {
    float v=0., a=.5;
    for(int i=0;i<oct;i++) { v+=a*noise(p); p*=2.; a*=.5; }
    return v;
}
\`\`\`

### VORONOI (copy exactly)
\`\`\`glsl
float voronoi(vec2 p, float jitter) {
    vec2 n = floor(p), f = fract(p);
    float d = 8.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) {
        vec2 g = vec2(x,y);
        vec2 o = hash2(n+g) * jitter;
        d = min(d, length(g+o-f));
    }
    return d;
}
\`\`\`

### COLOR TECHNIQUES
\`\`\`glsl
// Palette interpolation
vec3 pal(float t,vec3 a,vec3 b,vec3 c,vec3 d){return a+b*cos(TAU*(c*t+d));}

// HSV\u2192RGB
vec3 hsv2rgb(vec3 c){vec4 K=vec4(1.,2./3.,1./3.,3.);vec3 p=abs(fract(c.xxx+K.xyz)*6.-K.www);return c.z*mix(K.xxx,clamp(p-K.xxx,0.,1.),c.y);}

// Rainbow cycle: hsv2rgb(vec3(time + uv.x, 1., 1.))
\`\`\`

### EFFECT TYPES & DSL PATTERNS
| Type | What it does | DSL Pattern |
|------|--------------|-------------|
| synth | Generates image from nothing | \`synth().write(o0); render(o0)\` |
| filter | Transforms input image | \`noise().filter().write(o0)\` |
| mixer | Blends multiple inputs | \`a.blend(b).write(o0)\` |
| feedback | Uses previous frame | reads from \`prev\` texture |

### UNIFORM WIRING
\`\`\`javascript
// definition.js format
globals: {
  speed: { type: "float", default: 1.0, min: 0.1, max: 5.0, uniform: "speed" },
  color1: { type: "vec3", default: [1,0.5,0], uniform: "color1" },
  octaves: { type: "int", default: 4, min: 1, max: 8, uniform: "octaves" }
}
\`\`\`

### COMMON MISTAKES \u2192 FIXES
| Symptom | Cause | Fix |
|---------|-------|-----|
| Black output | fragColor not set | Add \`fragColor = vec4(result, 1.0);\` |
| Jumping animation | Raw time usage | Use \`sin(time*TAU)\` not \`time\` |
| "Unknown effect" | Wrong namespace | Use \`search user\` in DSL |
| Static/frozen | No time in shader | Drive a feature with a spatially delayed wave |
| Monochrome | No color mixing | Use \`mix(c1,c2,val)\` or HSV |
| Uniform ignored | Name mismatch | Match GLSL name to uniform: field |

### TOOL SEQUENCE (ALWAYS THIS ORDER)
1. \`create_effect(name, glsl, uniforms)\` \u2192 creates your effect
2. \`compile_dsl("search user\\nname().write(o0)\\nrender(o0)")\` \u2192 tests it
3. \`validate_effect()\` \u2192 checks output isn't blank/static

### QUICK REFERENCE
- Aspect ratio: \`resolution.x/resolution.y\`
- Center coords: \`uv - 0.5\` or \`(uv - 0.5) * vec2(aspect, 1.0)\`
- Polar: \`float a = atan(p.y, p.x); float r = length(p);\`
- Rotation: \`mat2(cos(a),-sin(a),sin(a),cos(a)) * p\`
- SDF circle: \`length(p) - radius\`
- Smooth edge: \`smoothstep(edge-blur, edge+blur, d)\`
`

export const CRITICAL_RULES: Record<string, string> = {
  generate: `
## CRITICAL RULES FOR SHADER GENERATION

${LOOP_GUIDANCE}

### User Effect Namespace
The effects you create belong to the USER namespace. They do not belong to synth/filter/etc.
\`\`\`
search user
myEffectName().write(o0)
render(o0)
\`\`\`

### Required GLSL Structure
\`\`\`glsl
#version 300 es
precision highp float;
precision highp int;

uniform float time;        // 0\u21921 normalized loop phase
uniform vec2 resolution;
// Your custom uniforms here

out vec4 fragColor;

#define TAU 6.28318530718

void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    float delay = 1.1 * uv.x + 0.3 * sin(4.0 * uv.y);
    float opening = 0.5 - 0.5 * cos(TAU * (time - delay));
    vec3 color = vec3(uv, opening);
    fragColor = vec4(color, 1.0);
}
\`\`\`
`,
  fix: `
##  COMMON FIXES

### "Unknown effect" Error
Your effect lives in USER namespace:
\`\`\`
search user          \u2190 REQUIRED for your effects
yourEffectName().write(o0)
render(o0)
\`\`\`

### Blank/Black Output
1. Check that the shader sets fragColor.
2. Check that the values are not all 0.0.
3. Add: \`fragColor = vec4(uv, 0.5, 1.0);\` to debug

### No Animation / Static
Inspect the value that reaches the shape. Delay it along a stable feature and check the result at
several phases with the camera still. A moving highlight should follow the new surface normal.
Compare neighbouring frames at the seam for position and velocity.

### Monochrome / No Color
Add color mixing:
\`\`\`glsl
vec3 color1 = vec3(1.0, 0.5, 0.0);  // orange
vec3 color2 = vec3(0.0, 0.5, 1.0);  // blue
vec3 finalColor = mix(color1, color2, value);
\`\`\`
`,
}
