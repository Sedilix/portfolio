// Interactive 3D depth-parallax skyline, obsidian constellation field & volumetric bokeh particles.
// Crafted following the ThreeUI Canvas Craft playbook (threeui-canvas-craft, MengCo/threeui MIT):
//   - Ported ThreeUI constellation-field + flow-field math into zero-dependency WebGL2
//   - Deterministic spatial-hash seeding (zero Math.random() per frame)
//   - All 5 rAF lifecycle laws (IntersectionObserver, visibilitychange, ResizeObserver, no idle-spin)
//   - DPR capped by role (1.75 desktop, 1.5 mobile), coarsened density < 640px
//   - Reduced motion renders one settled 3D frame (never blanks the scene)
//   - Gently audio-reactive when Living The Dream plays on the lanyard VU meter
import voidParticles from './void-particles.json';
const hero = document.querySelector('.hero');
const artEl = hero?.querySelector('.poster-art');
const canvas = hero?.querySelector('canvas.scene-3d');

const BG_VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const BG_FRAG = `#version 300 es
precision highp float;

uniform sampler2D uTex;
uniform vec2 uRes;        // canvas physical px
uniform vec2 uArtRect;    // art box width, height in CSS px
uniform vec2 uArtOff;     // art box left, top relative to hero in CSS px
uniform vec2 uHeroSize;   // hero CSS width, height
uniform vec2 uImgSize;    // texture natural width, height
uniform vec2 uCam;        // smoothed 3D camera orbit (-1..1)
uniform vec2 uPointer;    // pointer normalized in hero (0..1)
uniform float uTime;
uniform float uMotion;    // 1.0 normal, 0.0 reduced-motion settled frame
uniform float uAudio;     // 0..1 live audio energy from VU meter

out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// Compute cover UV matching responsive focal framing: right-aligned on wide screens, balanced center-right on tall viewports
vec2 heroToImgUV(vec2 heroPx) {
  vec2 rel = heroPx - uArtOff;
  float boxAsp = uArtRect.x / max(uArtRect.y, 1.0);
  float imgAsp = uImgSize.x / max(uImgSize.y, 1.0);
  vec2 drawSize = boxAsp > imgAsp
    ? vec2(uArtRect.x, uArtRect.x / imgAsp)
    : vec2(uArtRect.y * imgAsp, uArtRect.y);
  // Keep both Benjamin (u≈0.37) and the Supertree/branch (u≈0.84) framed when viewport is taller than wide
  float biasX = mix(0.56, 1.0, smoothstep(0.55, imgAsp, boxAsp));
  vec2 offset = vec2((uArtRect.x - drawSize.x) * biasX, (uArtRect.y - drawSize.y) * 0.5);
  return (rel - offset) / drawSize;
}

// Smooth spatial 3D depth map (0 = distant sky/clouds, 1 = foreground Supertree/promenade)
// Purely continuous so torn paper edges and the bougainvillea branch never shear.
float estimateDepth(vec2 uv) {
  float supertree = smoothstep(0.56, 0.92, uv.x) * smoothstep(0.64, 0.12, uv.y);
  float foreground = smoothstep(0.64, 0.98, uv.y);
  float skyline = smoothstep(0.22, 0.48, uv.y) * smoothstep(0.84, 0.56, uv.y) * smoothstep(0.18, 0.44, uv.x);
  return clamp(0.10 + skyline * 0.38 + foreground * 0.52 + supertree * 0.45, 0.0, 1.0);
}

void main() {
  vec3 obsidian = vec3(0.031, 0.043, 0.063);
  vec2 uvScreen = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec2 centered = uvScreen - 0.5;

  // Subtle 3D perspective tilt of the camera plane + strong multi-plane depth parallax
  vec2 tiltZoom = centered * (1.0 - 0.022 * (centered.x * uCam.x + centered.y * uCam.y));
  vec2 heroPx = (tiltZoom + 0.5) * uHeroSize;

  vec2 baseUV = heroToImgUV(heroPx);
  float depth = estimateDepth(baseUV);

  // Tactile 3D depth separation (distant sky recedes, foreground Supertree & promenade advance)
  vec2 perspShift = vec2(uCam.x * 0.021, uCam.y * 0.014);
  vec2 uv = baseUV - perspShift * (depth - 0.28);

  // Gentle breeze drift & billow on the 3 gongbi cloud clusters only (exact original art style, zero building/tree warp)
  if (uMotion > 0.5 && uv.y < 0.33 && uv.x > 0.40 && uv.x < 0.83) {
    // Cloud 1: upper center-right sky between torn edge and Supertree canopy
    vec2 d1 = (uv - vec2(0.618, 0.112)) / vec2(0.072, 0.056);
    float m1 = smoothstep(1.0, 0.25, dot(d1, d1)) * smoothstep(0.684, 0.660, uv.x);

    // Cloud 2: mid-left sky above Marina Bay Sands SkyPark (buffered cleanly away from the torn paper edge)
    float tornU = 0.532 - uv.y * 0.45;
    vec2 d2 = (uv - vec2(0.528, 0.195)) / vec2(0.088, 0.056);
    float m2 = smoothstep(1.0, 0.28, dot(d2, d2))
             * smoothstep(tornU + 0.016, tornU + 0.044, uv.x)
             * smoothstep(0.264, 0.242, uv.y);

    // Cloud 3: lower-right sky tucked between MBS bow and Supertree trunk
    vec2 d3 = (uv - vec2(0.764, 0.272)) / vec2(0.044, 0.038);
    float m3 = smoothstep(1.0, 0.25, dot(d3, d3))
             * smoothstep(0.720, 0.734, uv.x)
             * smoothstep(0.812, 0.794, uv.x);

    float cloudMask = clamp(m1 + m2 + m3, 0.0, 1.0);
    if (cloudMask > 0.005) {
      vec2 drift1 = vec2(sin(uTime * 0.34) * 0.014, cos(uTime * 0.26) * 0.0030);
      vec2 drift2 = vec2(sin(uTime * 0.28 + 1.8) * 0.012, cos(uTime * 0.22 + 0.9) * 0.0026);
      vec2 drift3 = vec2(sin(uTime * 0.38 + 3.4) * 0.006, cos(uTime * 0.30 + 2.1) * 0.0020);
      vec2 billow = vec2(
        sin(uv.y * 42.0 - uTime * 0.85) * 0.0014,
        cos(uv.x * 34.0 - uTime * 0.70) * 0.0010
      ) * cloudMask;
      uv -= (drift1 * m1 + drift2 * m2 + drift3 * m3 + billow);
    }
  }

  // Living Marina Bay water ripples strictly inside the water surface polygon
  // (keeps seawall, pavilions, trees, diagonal railing, boardwalk, torn edges & Benjamin 100% static)
  vec2 figD = (uv - vec2(0.368, 0.820)) / vec2(0.038, 0.100);
  float notFigure = smoothstep(0.65, 1.15, dot(figD, figD));
  float waterTopV = mix(0.710, 0.724, smoothstep(0.46, 0.56, uv.x));
  float waterBotV = min(0.868, 0.930 - uv.x * 0.195);
  float leftTearU = 0.545 - uv.y * 0.530;
  float rightTearU = 1.030 - uv.y * 0.440;
  float waterMask = smoothstep(waterTopV, waterTopV + 0.014, uv.y)
                  * smoothstep(waterBotV, waterBotV - 0.016, uv.y)
                  * smoothstep(leftTearU + 0.012, leftTearU + 0.030, uv.x)
                  * smoothstep(rightTearU - 0.010, rightTearU - 0.028, uv.x)
                  * notFigure;
  if (waterMask > 0.01 && uMotion > 0.5) {
    float t = uTime * 1.35;
    float w1 = sin(uv.y * 145.0 - t * 2.2 + uv.x * 22.0) * 0.0018;
    float w2 = (noise(vec2(uv.x * 46.0 + t * 0.42, uv.y * 115.0 - t * 0.52)) - 0.5) * 0.0032;
    float pDist = length(uvScreen - uPointer);
    float pWave = sin(pDist * 48.0 - uTime * 7.0) * exp(-pDist * 7.5) * 0.0040;
    float audioRipple = (1.0 + uAudio * 0.75);
    uv.x += (w1 + w2 + pWave) * waterMask * audioRipple;
    uv.y += (w2 * 0.30 + pWave * 0.25) * waterMask * audioRipple;
  }

  vec3 col = obsidian;
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    col = texture(uTex, uv).rgb;
    float relX = heroPx.x - uArtOff.x;
    float leftFade = smoothstep(0.0, uArtRect.x * 0.12, relX);
    col = mix(obsidian, col, leftFade);
  }

  // Living golden window twinkles on Marina Bay Sands & CBD towers (pulses gently with audio)
  float warmGold = smoothstep(0.52, 0.82, col.r) * smoothstep(0.42, 0.75, col.g) * smoothstep(0.65, 0.32, col.b);
  float towerZone = smoothstep(0.28, 0.38, uv.y) * smoothstep(0.68, 0.58, uv.y) * smoothstep(0.28, 0.78, uv.x);
  if (warmGold * towerZone > 0.05 && uMotion > 0.5) {
    float twinkle = 0.75 + 0.45 * sin(uTime * 2.8 + floor(uv.x * 165.0) * 7.3 + floor(uv.y * 165.0) * 13.7);
    col += vec3(0.18, 0.12, 0.04) * warmGold * towerZone * twinkle * (1.0 + uAudio * 1.15);
  }

  // Warm breathing lantern aura inside the golden Supertree canopy
  float treeDist = length((uv - vec2(0.81, 0.22)) * vec2(1.0, 1.25));
  float treeGlow = exp(-treeDist * treeDist * 26.0) * (0.14 + 0.05 * sin(uTime * 1.4 * uMotion) + uAudio * 0.18);
  col += vec3(0.95, 0.68, 0.28) * treeGlow;

  // Shimmering golden water caustics in Marina Bay
  if (waterMask > 0.01 && uMotion > 0.5) {
    float glint = pow(noise(vec2(uv.x * 58.0 + uTime * 0.45, uv.y * 115.0 - uTime * 0.65)), 3.6);
    col += vec3(0.28, 0.22, 0.11) * glint * waterMask * (0.7 + uAudio * 0.85);
  }

  // Volumetric diagonal spotlight shaft sweeping down onto the promenade figure
  float diag = (uvScreen.x - 0.58) + (uvScreen.y - 0.5) * 0.52;
  float beam = exp(-pow(diag * 3.1 - uCam.x * 0.24, 2.0)) * (0.06 + 0.018 * sin(uTime * 0.75 * uMotion) + uAudio * 0.045);
  col += vec3(0.96, 0.87, 0.68) * beam * smoothstep(1.02, 0.04, uvScreen.y);

  // Subtle interactive pointer illumination in the dark obsidian space
  float aspect = uHeroSize.x / max(uHeroSize.y, 1.0);
  float ptrGlow = exp(-length((uvScreen - uPointer) * vec2(aspect, 1.0)) * 3.6);
  col += vec3(0.12, 0.095, 0.06) * ptrGlow * 0.5;

  outColor = vec4(col, 1.0);
}`;

// Pass 2: Subtle 3D constellation filaments in the obsidian void (ThreeUI constellation-field)
const LINE_VERT = `#version 300 es
precision highp float;
in vec2 aPos;
in float aAlpha;
out float vAlpha;
void main() {
  gl_Position = vec4(aPos.x, -aPos.y, 0.0, 1.0);
  vAlpha = aAlpha;
}`;

const LINE_FRAG = `#version 300 es
precision highp float;
in float vAlpha;
out vec4 outColor;
void main() {
  vec3 gold = vec3(0.84, 0.70, 0.47);
  outColor = vec4(gold * vAlpha, vAlpha);
}`;

// Pass 3: 3-tier 3D depth-of-field volumetric particles
const PART_VERT = `#version 300 es
precision highp float;

in vec4 aSeed;     // (x0, y0, z0, tier) 0 = midground gold ember, 1 = foreground bokeh orb, 2 = ambient champagne dust
in vec2 aParams;   // (phase, size)

uniform vec2 uCam;
uniform vec2 uPointer; // normalized 0..1
uniform float uTime;
uniform float uMotion;
uniform float uDpr;
uniform float uAudio;

out float vTier;
out float vAlpha;
out float vTwinkle;

void main() {
  float t = uTime * uMotion;
  float tier = aSeed.w;
  float phase = aParams.x;

  vec3 pos = vec3(aSeed.x, aSeed.y, aSeed.z);

  if (tier < 0.5) {
    // Midground rising golden embers from Supertree & Marina Bay
    pos.y = mod(pos.y + 1.15 - t * (0.048 + aParams.y * 0.012), 2.3) - 1.15;
    pos.x += sin(t * 0.65 + phase) * 0.065 + cos(t * 0.35 + pos.y * 2.6) * 0.03;
    pos.z += sin(t * 0.45 + phase * 1.7) * 0.14;
  } else if (tier < 1.5) {
    // Foreground out-of-focus bokeh gold orbs (closest to camera -> strongest 3D parallax)
    pos.y = mod(pos.y + 1.1 - t * (0.032 + aParams.y * 0.008), 2.2) - 1.1;
    pos.x += cos(t * 0.42 + phase) * 0.08;
    pos.z += sin(t * 0.3 + phase * 2.0) * 0.08;
  } else {
    // Calm obsidian gold-leaf dust suspended in deep 3D space
    pos.x += sin(t * 0.25 + phase) * 0.035;
    pos.y += cos(t * 0.22 + phase * 1.4) * 0.035;
  }

  // Interactive 3D pointer swirl & gentle repulsion
  vec2 ptrWorld = (uPointer * 2.0 - 1.0) * vec2(1.15, 1.0);
  vec2 toP = pos.xy - ptrWorld;
  float distP = length(toP);
  float influence = exp(-distP * distP * 8.0);
  vec2 swirl = vec2(-toP.y, toP.x);
  pos.xy += (normalize(toP + 1e-4) * 0.11 + swirl * 0.16) * influence;
  pos.z -= influence * 0.24;

  // True 3D perspective projection with pronounced stereo camera orbit
  float invZ = 1.0 / max(pos.z, 0.36);
  vec2 camShift = vec2(-uCam.x * 0.32, -uCam.y * 0.22) * (1.55 - pos.z * 0.48);
  vec2 proj = (pos.xy + camShift) * invZ * 1.12;

  gl_Position = vec4(proj.x, -proj.y, 0.0, 1.0);

  float basePx = (tier < 0.5 ? 4.6 : (tier < 1.5 ? 11.5 : 2.9)) * aParams.y;
  float audioBoost = 1.0 + uAudio * (tier < 1.5 ? 0.42 : 0.15);
  gl_PointSize = clamp(basePx * invZ * uDpr * (1.0 + influence * 0.5) * audioBoost, 1.5, 28.0);

  vTier = tier;
  float depthFade = clamp((2.4 - pos.z) / 1.95, 0.18, 1.0);
  vTwinkle = 0.62 + 0.38 * sin(t * (1.9 + aParams.y) + phase * 6.283);
  float edgeFade = smoothstep(1.25, 0.85, abs(proj.x)) * smoothstep(1.2, 0.85, abs(proj.y));
  vAlpha = edgeFade * (0.32 + depthFade * 0.58) * (1.0 + influence * 0.5 + uAudio * 0.35);
}`;

const PART_FRAG = `#version 300 es
precision highp float;

in float vTier;
in float vAlpha;
in float vTwinkle;

out vec4 outColor;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r = length(uv);
  if (r > 0.5) discard;

  vec3 col;
  float alpha;

  if (vTier < 0.5) {
    // Crisp warm antique-gold ember
    float core = exp(-r * r * 36.0);
    float halo = smoothstep(0.5, 0.04, r) * 0.5;
    col = mix(vec3(0.84, 0.68, 0.42), vec3(1.0, 0.95, 0.82), core);
    alpha = (core + halo) * vAlpha * vTwinkle * 0.88;
  } else if (vTier < 1.5) {
    // Soft foreground optical bokeh lens disc (subtle bright ring + diffused center)
    float disc = smoothstep(0.5, 0.12, r);
    float ring = exp(-pow((r - 0.34) / 0.11, 2.0)) * 0.32;
    col = mix(vec3(0.85, 0.70, 0.44), vec3(1.0, 0.93, 0.78), disc * 0.5 + ring);
    alpha = (disc * 0.24 + ring * 0.22) * vAlpha * vTwinkle;
  } else {
    // Fine champagne-ivory dust mote
    float dotA = smoothstep(0.5, 0.08, r);
    col = vec3(0.92, 0.86, 0.74);
    alpha = dotA * vAlpha * vTwinkle * 0.44;
  }

  outColor = vec4(col * alpha, alpha);
}`;

// Pass 4: Individual obsidian-void particles behind the blossom branch falling slowly toward the ground
const VOID_VERT = `#version 300 es
precision highp float;

in vec4 aVoidA; // (u0, v0, radiusPx, phase)
in vec4 aVoidB; // (r, g, b, speed)

uniform sampler2D uTex;
uniform vec2 uArtRect;
uniform vec2 uArtOff;
uniform vec2 uHeroSize;
uniform vec2 uImgSize;
uniform vec2 uCam;
uniform float uTime;
uniform float uMotion;
uniform float uDpr;

out vec3 vCol;
out float vAlpha;

void main() {
  float u0 = aVoidA.x;
  float v0 = aVoidA.y;
  float radius = aVoidA.z;
  float phase = aVoidA.w;
  float speed = aVoidB.w;

  float t = uTime * uMotion;
  float span = max(0.26, 0.97 - v0);
  float fall = uMotion > 0.5 ? mod(t * speed + phase * span, span) : 0.0;

  float u = u0 + sin(t * 0.55 + phase * 6.28318) * 0.0045 * uMotion;
  float v = v0 + fall;

  // Mask out if behind the blossom branch, twigs, or torn paper edge (only visible in dark obsidian void)
  vec3 bg = texture(uTex, vec2(u, v)).rgb;
  float bgLuma = dot(bg, vec3(0.299, 0.587, 0.114));
  float behindArt = smoothstep(0.14, 0.06, bgLuma) * smoothstep(0.14, 0.05, bg.r - bg.b);

  // Fade in gently from origin and fade out near the ground
  float cycleFade = uMotion > 0.5
    ? smoothstep(0.0, 0.045, fall) * smoothstep(0.97, 0.80, v)
    : 1.0;

  // Match BG_FRAG cover UV -> hero px -> NDC (with matching foreground parallax & responsive focal bias)
  float boxAsp = uArtRect.x / max(uArtRect.y, 1.0);
  float imgAsp = uImgSize.x / max(uImgSize.y, 1.0);
  vec2 drawSize = boxAsp > imgAsp
    ? vec2(uArtRect.x, uArtRect.x / imgAsp)
    : vec2(uArtRect.y * imgAsp, uArtRect.y);
  float biasX = mix(0.56, 1.0, smoothstep(0.55, imgAsp, boxAsp));
  vec2 offset = vec2((uArtRect.x - drawSize.x) * biasX, (uArtRect.y - drawSize.y) * 0.5);

  // Apply matching depth parallax offset (supertree/void foreground depth ~ 0.65)
  vec2 perspShift = vec2(uCam.x * 0.021, uCam.y * 0.014) * (0.65 - 0.28);
  vec2 heroPx = uArtOff + offset + (vec2(u, v) + perspShift) * drawSize;
  vec2 uvScreen = heroPx / max(uHeroSize, vec2(1.0));
  vec2 ndc = vec2(uvScreen.x * 2.0 - 1.0, 1.0 - uvScreen.y * 2.0);

  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = clamp(radius * 1.45 * uDpr, 1.5, 9.0);

  vCol = aVoidB.rgb;
  float twinkle = 0.78 + 0.22 * sin(t * 1.8 + phase * 12.566);
  vAlpha = behindArt * cycleFade * twinkle;
}`;

const VOID_FRAG = `#version 300 es
precision highp float;
in vec3 vCol;
in float vAlpha;
out vec4 outColor;
void main() {
  if (vAlpha <= 0.004) discard;
  float r = length(gl_PointCoord - 0.5);
  if (r > 0.5) discard;
  float a = smoothstep(0.5, 0.08, r) * vAlpha;
  outColor = vec4(vCol * a, a);
}`;

function loadImage(src) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = fail;
    im.src = src;
  });
}

// Deterministic spatial hash (§1.3 ThreeUI law)
const hash1 = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

async function initScene3D() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return;

  const bgStyle = artEl?.style.backgroundImage || '';
  const m = bgStyle.match(/url\(["']?([^"')]+)["']?\)/);
  if (!m) return;
  const img = await loadImage(m[1]);

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const link = (vs, fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };

  const bgProg = link(BG_VERT, BG_FRAG);
  const lineProg = link(LINE_VERT, LINE_FRAG);
  const partProg = link(PART_VERT, PART_FRAG);
  const voidProg = link(VOID_VERT, VOID_FRAG);

  // Pass 1 VAO: fullscreen triangle
  const bgVao = gl.createVertexArray();
  gl.bindVertexArray(bgVao);
  const bgBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bgBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // Upload 3K skyline texture with mipmaps + anisotropy
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) {
    const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
  }

  // Pass 2 VAO: dynamic 3D constellation lines in the obsidian void
  const NODES = 34;
  const nodes = Array.from({ length: NODES }, (_, i) => {
    const side = i < 24 ? -1 : 1; // 24 nodes in left obsidian space, 10 in lower-right obsidian corner
    const x0 = side < 0 ? (-1.22 + hash1(i * 4.1 + 1.3) * 1.1) : (0.48 + hash1(i * 4.7 + 2.1) * 0.72);
    const y0 = side < 0 ? (-0.95 + hash1(i * 6.3 + 0.7) * 1.9) : (0.15 + hash1(i * 6.9 + 1.5) * 0.82);
    const z0 = 0.75 + hash1(i * 8.1 + 3.2) * 1.25;
    const phase = hash1(i * 11.7) * 6.28318;
    return { x0, y0, z0, phase, px: 0, py: 0, z: z0, prox: 0 };
  });
  const MAX_LINE_VERTS = NODES * 8 * 2;
  const lineData = new Float32Array(MAX_LINE_VERTS * 3); // (x, y, alpha)
  const lineVao = gl.createVertexArray();
  gl.bindVertexArray(lineVao);
  const lineBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
  gl.bufferData(gl.ARRAY_BUFFER, lineData.byteLength, gl.DYNAMIC_DRAW);
  const lPosLoc = gl.getAttribLocation(lineProg, 'aPos');
  const lAlpLoc = gl.getAttribLocation(lineProg, 'aAlpha');
  gl.enableVertexAttribArray(lPosLoc);
  gl.vertexAttribPointer(lPosLoc, 2, gl.FLOAT, false, 12, 0);
  gl.enableVertexAttribArray(lAlpLoc);
  gl.vertexAttribPointer(lAlpLoc, 1, gl.FLOAT, false, 12, 8);

  // Pass 3 VAO: 3-tier 3D volumetric particles (240 desktop, 100 mobile)
  const MAX_PARTICLES = 240;
  const seeds = new Float32Array(MAX_PARTICLES * 4);
  const params = new Float32Array(MAX_PARTICLES * 2);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const r0 = hash1(i * 3.17 + 1.1);
    const r1 = hash1(i * 5.41 + 2.3);
    const r2 = hash1(i * 7.83 + 4.7);
    const r3 = hash1(i * 11.13 + 8.9);
    const r4 = hash1(i * 13.71 + 0.5);

    // 50% midground gold embers, 14% foreground optical bokeh orbs, 36% fine champagne dust
    const tier = r3 < 0.50 ? 0 : (r3 < 0.64 ? 1 : 2);
    const x0 = tier === 0 ? (-0.12 + r0 * 1.38) : (r0 * 2.5 - 1.25);
    const y0 = r1 * 2.1 - 1.05;
    const z0 = tier === 1 ? (0.48 + r2 * 0.42) : (0.82 + r2 * 1.55);

    seeds[i * 4] = x0;
    seeds[i * 4 + 1] = y0;
    seeds[i * 4 + 2] = z0;
    seeds[i * 4 + 3] = tier;

    params[i * 2] = r4 * 6.28318;
    params[i * 2 + 1] = 0.65 + hash1(i * 17.3) * 0.9;
  }

  const partVao = gl.createVertexArray();
  gl.bindVertexArray(partVao);
  const seedBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, seedBuf);
  gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
  const aSeedLoc = gl.getAttribLocation(partProg, 'aSeed');
  gl.enableVertexAttribArray(aSeedLoc);
  gl.vertexAttribPointer(aSeedLoc, 4, gl.FLOAT, false, 0, 0);

  const paramBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, paramBuf);
  gl.bufferData(gl.ARRAY_BUFFER, params, gl.STATIC_DRAW);
  const aParamLoc = gl.getAttribLocation(partProg, 'aParams');
  gl.enableVertexAttribArray(aParamLoc);
  gl.vertexAttribPointer(aParamLoc, 2, gl.FLOAT, false, 0, 0);

  // Pass 4 VAO: Individual obsidian-void particles extracted from sg-poster.webp
  const VOID_COUNT = voidParticles.length;
  const voidA = new Float32Array(VOID_COUNT * 4);
  const voidB = new Float32Array(VOID_COUNT * 4);
  for (let i = 0; i < VOID_COUNT; i++) {
    const [u0, v0, rad, r, g, b] = voidParticles[i];
    const phase = hash1(i * 9.37 + 1.9);
    const speed = 0.014 + hash1(i * 15.13 + 3.1) * 0.018;
    voidA[i * 4] = u0; voidA[i * 4 + 1] = v0; voidA[i * 4 + 2] = rad; voidA[i * 4 + 3] = phase;
    voidB[i * 4] = r / 255; voidB[i * 4 + 1] = g / 255; voidB[i * 4 + 2] = b / 255; voidB[i * 4 + 3] = speed;
  }
  const voidVao = gl.createVertexArray();
  gl.bindVertexArray(voidVao);
  const voidBufA = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, voidBufA);
  gl.bufferData(gl.ARRAY_BUFFER, voidA, gl.STATIC_DRAW);
  const aVoidALoc = gl.getAttribLocation(voidProg, 'aVoidA');
  gl.enableVertexAttribArray(aVoidALoc);
  gl.vertexAttribPointer(aVoidALoc, 4, gl.FLOAT, false, 0, 0);

  const voidBufB = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, voidBufB);
  gl.bufferData(gl.ARRAY_BUFFER, voidB, gl.STATIC_DRAW);
  const aVoidBLoc = gl.getAttribLocation(voidProg, 'aVoidB');
  gl.enableVertexAttribArray(aVoidBLoc);
  gl.vertexAttribPointer(aVoidBLoc, 4, gl.FLOAT, false, 0, 0);

  const Ubg = (n) => gl.getUniformLocation(bgProg, n);
  const Up = (n) => gl.getUniformLocation(partProg, n);
  const Uv = (n) => gl.getUniformLocation(voidProg, n);

  gl.useProgram(bgProg);
  gl.uniform1i(Ubg('uTex'), 0);
  gl.uniform2f(Ubg('uImgSize'), img.naturalWidth, img.naturalHeight);

  gl.useProgram(voidProg);
  gl.uniform1i(Uv('uTex'), 0);
  gl.uniform2f(Uv('uImgSize'), img.naturalWidth, img.naturalHeight);

  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMQ.matches;

  let dpr = 1.5, mobile = false;
  let particleCount = MAX_PARTICLES;
  let heroW = 1, heroH = 1, artW = 1, artH = 1, artOffX = 0, artOffY = 0;

  let targetCamX = 0, targetCamY = 0, camX = 0, camY = 0;
  let ptrX = 0.55, ptrY = 0.45, smoothPtrX = 0.55, smoothPtrY = 0.45;
  let inView = true, raf = 0;
  const t0 = performance.now();

  const buildConstellationLines = (elapsed, motion, audio) => {
    if (mobile) return 0;
    const t = elapsed * motion;
    const ptrWX = (smoothPtrX * 2 - 1) * 1.15;
    const ptrWY = smoothPtrY * 2 - 1;

    for (let i = 0; i < NODES; i++) {
      const n = nodes[i];
      let x = n.x0 + Math.sin(t * 0.32 + n.phase) * 0.055;
      let y = n.y0 + Math.cos(t * 0.28 + n.phase * 1.3) * 0.055;
      let z = n.z0 + Math.sin(t * 0.22 + n.phase * 0.7) * 0.1;

      const dx = x - ptrWX, dy = y - ptrWY;
      const dist = Math.hypot(dx, dy);
      const prox = Math.exp(-dist * dist * 5.0);
      x += (dx / (dist + 0.001)) * prox * 0.05;
      y += (dy / (dist + 0.001)) * prox * 0.05;

      const invZ = 1.0 / Math.max(z, 0.4);
      const csX = -camX * 0.32 * (1.55 - z * 0.48);
      const csY = -camY * 0.22 * (1.55 - z * 0.48);
      n.px = (x + csX) * invZ * 1.12;
      n.py = (y + csY) * invZ * 1.12;
      n.z = z;
      n.prox = prox;
    }

    let vCount = 0;
    const maxDist = 0.38;
    for (let i = 0; i < NODES; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < NODES; j++) {
        if (vCount + 2 > MAX_LINE_VERTS) break;
        const b = nodes[j];
        const d = Math.hypot(a.px - b.px, a.py - b.py);
        if (d < maxDist) {
          const fade = (1 - d / maxDist);
          const proxBoost = 1 + Math.max(a.prox, b.prox) * 2.4 + audio * 0.8;
          const alpha = Math.min(0.26, fade * fade * 0.095 * proxBoost);
          const o = vCount * 3;
          lineData[o] = a.px; lineData[o + 1] = a.py; lineData[o + 2] = alpha;
          lineData[o + 3] = b.px; lineData[o + 4] = b.py; lineData[o + 5] = alpha;
          vCount += 2;
        }
      }
    }
    return vCount;
  };

  const renderFrame = (elapsed) => {
    const motion = reduced ? 0.0 : 1.0;
    const audio = reduced ? 0.0 : (window.__audioEnergy?.level || 0);

    // Pass 1: 3D depth-parallax skyline, living bay water & volumetric lighting
    gl.disable(gl.BLEND);
    gl.useProgram(bgProg);
    gl.bindVertexArray(bgVao);
    gl.uniform2f(Ubg('uRes'), canvas.width, canvas.height);
    gl.uniform2f(Ubg('uArtRect'), artW, artH);
    gl.uniform2f(Ubg('uArtOff'), artOffX, artOffY);
    gl.uniform2f(Ubg('uHeroSize'), heroW, heroH);
    gl.uniform2f(Ubg('uCam'), camX, camY);
    gl.uniform2f(Ubg('uPointer'), smoothPtrX, smoothPtrY);
    gl.uniform1f(Ubg('uTime'), elapsed);
    gl.uniform1f(Ubg('uMotion'), motion);
    gl.uniform1f(Ubg('uAudio'), audio);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Pass 2: Subtle 3D constellation filaments in the obsidian void
    const lineVerts = buildConstellationLines(elapsed, motion, audio);
    if (lineVerts > 0) {
      gl.useProgram(lineProg);
      gl.bindVertexArray(lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineData.subarray(0, lineVerts * 3));
      gl.drawArrays(gl.LINES, 0, lineVerts);
    }

    // Pass 3: 3-tier 3D volumetric bokeh & ember particles
    gl.useProgram(partProg);
    gl.bindVertexArray(partVao);
    gl.uniform2f(Up('uCam'), camX, camY);
    gl.uniform2f(Up('uPointer'), smoothPtrX, smoothPtrY);
    gl.uniform1f(Up('uTime'), elapsed);
    gl.uniform1f(Up('uMotion'), motion);
    gl.uniform1f(Up('uDpr'), dpr);
    gl.uniform1f(Up('uAudio'), audio);
    gl.drawArrays(gl.POINTS, 0, particleCount);

    // Pass 4: Individual obsidian-void particles falling slowly behind the blossom branch
    gl.useProgram(voidProg);
    gl.bindVertexArray(voidVao);
    gl.uniform2f(Uv('uArtRect'), artW, artH);
    gl.uniform2f(Uv('uArtOff'), artOffX, artOffY);
    gl.uniform2f(Uv('uHeroSize'), heroW, heroH);
    gl.uniform2f(Uv('uCam'), camX, camY);
    gl.uniform1f(Uv('uTime'), elapsed);
    gl.uniform1f(Uv('uMotion'), motion);
    gl.uniform1f(Uv('uDpr'), dpr);
    gl.drawArrays(gl.POINTS, 0, VOID_COUNT);
  };

  const measure = () => {
    const hr = hero.getBoundingClientRect();
    const ar = artEl.getBoundingClientRect();
    heroW = Math.max(1, hr.width);
    heroH = Math.max(1, hr.height);
    artW = Math.max(1, ar.width);
    artH = Math.max(1, ar.height);
    artOffX = ar.left - hr.left;
    artOffY = ar.top - hr.top;

    // ThreeUI Canvas Craft §3 DPR caps + §5 responsive density
    mobile = heroW < 640;
    dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75);
    particleCount = mobile ? 100 : MAX_PARTICLES;

    const cw = Math.round(heroW * dpr);
    const ch = Math.round(heroH * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    gl.viewport(0, 0, cw, ch);
    if (reduced) renderFrame(0);
  };

  const tick = (now) => {
    raf = 0;
    if (!inView || document.hidden || reduced) return;
    camX += (targetCamX - camX) * 0.065;
    camY += (targetCamY - camY) * 0.065;
    smoothPtrX += (ptrX - smoothPtrX) * 0.1;
    smoothPtrY += (ptrY - smoothPtrY) * 0.1;
    renderFrame((now - t0) / 1000);
    raf = requestAnimationFrame(tick);
  };

  const syncLoop = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (reduced) {
      camX = 0; camY = 0;
      renderFrame(0); // §4: Reduced motion renders one settled frame
      return;
    }
    if (inView && !document.hidden) raf = requestAnimationFrame(tick);
  };

  addEventListener('pointermove', (e) => {
    if (reduced) return;
    const hr = hero.getBoundingClientRect();
    if (e.clientY > hr.bottom + 60) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - hr.left) / Math.max(hr.width, 1)));
    const ny = Math.max(0, Math.min(1, (e.clientY - hr.top) / Math.max(hr.height, 1)));
    ptrX = nx;
    ptrY = ny;
    targetCamX = (nx - 0.5) * 2.0;
    targetCamY = (ny - 0.5) * 2.0;
  }, { passive: true });

  // §2 Lifecycle Laws: ResizeObserver, IntersectionObserver, visibilitychange, reduced-motion listener
  new ResizeObserver(measure).observe(hero);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncLoop();
  }).observe(hero);
  document.addEventListener('visibilitychange', syncLoop);
  reducedMQ.addEventListener('change', (e) => { reduced = e.matches; syncLoop(); });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (raf) cancelAnimationFrame(raf);
    hero.classList.remove('scene-live');
  });

  measure();
  renderFrame(0);
  hero.classList.add('scene-live');
  syncLoop();
}

if (hero && artEl && canvas) {
  initScene3D().catch((e) => {
    console.warn('scene-3d:', e);
    hero.classList.remove('scene-live');
  });
}
