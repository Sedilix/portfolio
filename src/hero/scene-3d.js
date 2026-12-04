// Interactive 3D depth-parallax skyline & volumetric particle field.
// Crafted following the ThreeUI Canvas Craft playbook (threeui-canvas-craft, MengCo/threeui MIT):
//   - Zero dependencies (pure WebGL2), deterministic spatial-hash particle seeding
//   - All 5 rAF lifecycle laws (IntersectionObserver, visibilitychange, ResizeObserver, no idle-spin)
//   - DPR capped by role (1.75 desktop, 1.5 mobile), coarsened particle density < 640px
//   - Reduced motion renders one settled 3D frame (never blanks the scene)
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

// Compute cover UV matching CSS: background-size: cover; background-position: right center;
vec2 heroToImgUV(vec2 heroPx) {
  vec2 rel = heroPx - uArtOff;
  float boxAsp = uArtRect.x / max(uArtRect.y, 1.0);
  float imgAsp = uImgSize.x / max(uImgSize.y, 1.0);
  vec2 drawSize = boxAsp > imgAsp
    ? vec2(uArtRect.x, uArtRect.x / imgAsp)
    : vec2(uArtRect.y * imgAsp, uArtRect.y);
  vec2 offset = vec2(uArtRect.x - drawSize.x, (uArtRect.y - drawSize.y) * 0.5);
  return (rel - offset) / drawSize;
}

// Estimate procedural 3D depth map (0 = far sky/obsidian, 1 = foreground Supertree/promenade)
float estimateDepth(vec2 uv, vec3 col) {
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  // Dark obsidian background sits behind the torn reveal
  float inTear = smoothstep(0.06, 0.18, luma);
  // Foreground Supertree & bougainvillea on right-upper tear
  float supertree = smoothstep(0.62, 0.88, uv.x) * smoothstep(0.62, 0.12, uv.y);
  // Foreground waterfront & spotlight pool at bottom
  float foreground = smoothstep(0.68, 0.96, uv.y);
  // Midground Marina Bay Sands & skyline towers
  float skyline = smoothstep(0.24, 0.52, uv.y) * smoothstep(0.84, 0.58, uv.y) * smoothstep(0.22, 0.45, uv.x);
  return inTear * clamp(0.18 + skyline * 0.42 + foreground * 0.55 + supertree * 0.65, 0.0, 1.0);
}

void main() {
  vec3 obsidian = vec3(0.031, 0.043, 0.063);
  vec2 uvScreen = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec2 heroPx = uvScreen * uHeroSize;

  // Base UV in artwork space
  vec2 baseUV = heroToImgUV(heroPx);

  // Subtle 3D perspective camera tilt + depth-layered parallax
  vec2 centered = uvScreen - 0.5;
  vec2 perspShift = vec2(uCam.x * 0.012, uCam.y * 0.009) * (1.0 + length(centered) * 0.35);

  vec3 probe = (baseUV.x >= 0.0 && baseUV.x <= 1.0 && baseUV.y >= 0.0 && baseUV.y <= 1.0)
    ? texture(uTex, baseUV).rgb
    : obsidian;
  float depth = estimateDepth(baseUV, probe);

  // Iterative 2-step parallax occlusion mapping for smooth 3D relief
  vec2 parUV = baseUV - perspShift * (depth - 0.25) * 1.45;
  vec3 probe2 = (parUV.x >= 0.0 && parUV.x <= 1.0 && parUV.y >= 0.0 && parUV.y <= 1.0)
    ? texture(uTex, parUV).rgb
    : obsidian;
  float depth2 = estimateDepth(parUV, probe2);
  vec2 uv = baseUV - perspShift * (0.5 * (depth + depth2) - 0.25) * 1.45;

  // Gentle breathing water ripples in the Marina Bay region (uv.y between 0.68 and 0.87)
  float waterMask = smoothstep(0.67, 0.72, uv.y) * smoothstep(0.89, 0.84, uv.y)
                  * smoothstep(0.06, 0.16, dot(probe2, vec3(0.3, 0.59, 0.11)));
  if (waterMask > 0.01 && uMotion > 0.5) {
    float t = uTime * 1.35;
    float w1 = sin(uv.y * 120.0 - t * 2.2 + uv.x * 22.0) * 0.0011;
    float w2 = (noise(vec2(uv.x * 38.0 + t * 0.35, uv.y * 95.0 - t * 0.5)) - 0.5) * 0.0022;
    // Interactive pointer ripple across the bay
    float pDist = length(uvScreen - uPointer);
    float pWave = sin(pDist * 45.0 - uTime * 6.5) * exp(-pDist * 8.0) * 0.0028;
    uv.x += (w1 + w2 + pWave) * waterMask;
    uv.y += (w2 * 0.4 + pWave * 0.35) * waterMask;
  }

  vec3 col = obsidian;
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    col = texture(uTex, uv).rgb;
    // Match .poster-art feathered left edge into #080b10
    float relX = heroPx.x - uArtOff.x;
    float leftFade = smoothstep(0.0, uArtRect.x * 0.12, relX);
    col = mix(obsidian, col, leftFade);
  }

  // Subtle living warm-gold window twinkle on Marina Bay Sands & CBD towers
  float warmGold = smoothstep(0.55, 0.82, col.r) * smoothstep(0.45, 0.75, col.g) * smoothstep(0.65, 0.35, col.b);
  float towerZone = smoothstep(0.28, 0.38, uv.y) * smoothstep(0.68, 0.58, uv.y) * smoothstep(0.30, 0.78, uv.x);
  if (warmGold * towerZone > 0.05 && uMotion > 0.5) {
    float twinkle = 0.85 + 0.35 * sin(uTime * 2.6 + floor(uv.x * 160.0) * 7.3 + floor(uv.y * 160.0) * 13.7);
    col += vec3(0.14, 0.10, 0.04) * warmGold * towerZone * twinkle;
  }

  // Soft golden water caustic glint
  if (waterMask > 0.01 && uMotion > 0.5) {
    float glint = pow(noise(vec2(uv.x * 55.0 + uTime * 0.4, uv.y * 110.0 - uTime * 0.6)), 4.0);
    col += vec3(0.22, 0.18, 0.10) * glint * waterMask * 0.65;
  }

  // Subtle volumetric diagonal light shaft breathing along the torn beam
  float diag = (uvScreen.x - 0.58) + (uvScreen.y - 0.5) * 0.52;
  float beam = exp(-pow(diag * 3.2 - uCam.x * 0.18, 2.0)) * (0.045 + 0.015 * sin(uTime * 0.7 * uMotion));
  col += vec3(0.95, 0.85, 0.65) * beam * smoothstep(1.0, 0.05, uvScreen.y);

  // Subtle interactive pointer illumination glow in the dark void
  float ptrGlow = exp(-length((uvScreen - uPointer) * vec2(uHeroSize.x / max(uHeroSize.y, 1.0), 1.0)) * 3.8);
  col += vec3(0.10, 0.08, 0.05) * ptrGlow * 0.45;

  outColor = vec4(col, 1.0);
}`;

const PART_VERT = `#version 300 es
precision highp float;

in vec4 aSeed;     // (x0, y0, z0, kind) deterministic spatial hash
in vec2 aParams;   // (phase, size)

uniform vec2 uRes;
uniform vec2 uCam;
uniform vec2 uPointer; // normalized 0..1
uniform float uTime;
uniform float uMotion;
uniform float uDpr;

out float vKind;
out float vAlpha;
out float vDepth;
out float vTwinkle;

void main() {
  float t = uTime * uMotion;
  float kind = aSeed.w; // 0 = gold ember/mote, 1 = crimson blossom petal, 2 = ambient obsidian dust
  float phase = aParams.x;

  // 3D world space coordinates: x in [-1.35, 1.35], y in [-1.05, 1.05], z in [0.45, 2.4]
  vec3 pos = vec3(aSeed.x, aSeed.y, aSeed.z);

  if (kind < 0.5) {
    // Rising golden lantern embers / fireflies drifting upward & swirling gently
    pos.y = mod(pos.y + 1.15 - t * (0.045 + aParams.y * 0.012), 2.3) - 1.15;
    pos.x += sin(t * 0.65 + phase) * 0.06 + cos(t * 0.35 + pos.y * 2.5) * 0.03;
    pos.z += sin(t * 0.45 + phase * 1.7) * 0.14;
  } else if (kind < 1.5) {
    // Crimson bougainvillea petals drifting diagonally from upper-right Supertree edge
    float drift = mod(t * 0.055 + phase * 0.3, 1.0);
    pos.x = mix(0.95, -0.35, drift) + sin(t * 1.1 + phase) * 0.05;
    pos.y = mix(-0.75, 0.95, drift) + cos(t * 0.9 + phase * 1.3) * 0.04;
    pos.z = 0.65 + 0.55 * sin(phase * 3.1 + t * 0.4);
  } else {
    // Calm deep-space obsidian gold dust suspended around the lanyard
    pos.x += sin(t * 0.25 + phase) * 0.035;
    pos.y += cos(t * 0.22 + phase * 1.4) * 0.035;
  }

  // Interactive 3D pointer repulsion + swirl field
  vec2 ptrWorld = (uPointer * 2.0 - 1.0) * vec2(1.15, 1.0);
  vec2 toP = pos.xy - ptrWorld;
  float distP = length(toP);
  float influence = exp(-distP * distP * 9.5);
  vec2 swirl = vec2(-toP.y, toP.x);
  pos.xy += (normalize(toP + 1e-4) * 0.09 + swirl * 0.12) * influence;
  pos.z -= influence * 0.22;

  // 3D perspective camera orbit driven by pointer
  float invZ = 1.0 / max(pos.z, 0.35);
  vec2 camShift = vec2(-uCam.x * 0.22, -uCam.y * 0.15) * (1.45 - pos.z * 0.45);
  vec2 proj = (pos.xy + camShift) * invZ * 1.12;

  gl_Position = vec4(proj.x, -proj.y, 0.0, 1.0);

  // Depth-of-field point size
  float basePx = (kind < 0.5 ? 5.8 : (kind < 1.5 ? 8.2 : 3.4)) * aParams.y;
  gl_PointSize = clamp(basePx * invZ * uDpr * (1.0 + influence * 0.55), 1.5, 22.0);

  vKind = kind;
  vDepth = clamp((2.4 - pos.z) / 2.0, 0.15, 1.0);
  vTwinkle = 0.65 + 0.35 * sin(t * (1.8 + aParams.y) + phase * 6.283);
  // Soft fade near screen edges
  float edgeFade = smoothstep(1.25, 0.85, abs(proj.x)) * smoothstep(1.2, 0.85, abs(proj.y));
  vAlpha = edgeFade * (0.35 + vDepth * 0.55) * (1.0 + influence * 0.45);
}`;

const PART_FRAG = `#version 300 es
precision highp float;

in float vKind;
in float vAlpha;
in float vDepth;
in float vTwinkle;

out vec4 outColor;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r = length(uv);
  if (r > 0.5) discard;

  vec3 col;
  float alpha;

  if (vKind < 0.5) {
    // Warm antique-gold glowing ember with bright core + soft bokeh halo
    float core = exp(-r * r * 36.0);
    float halo = smoothstep(0.5, 0.05, r) * 0.55;
    col = mix(vec3(0.84, 0.68, 0.42), vec3(1.0, 0.95, 0.82), core);
    alpha = (core + halo) * vAlpha * vTwinkle * 0.9;
  } else if (vKind < 1.5) {
    // Delicate stylized crimson bougainvillea petal silhouette
    vec2 p = vec2(uv.x * 1.35, uv.y * 0.95);
    float petal = smoothstep(0.46, 0.18, length(p));
    col = mix(vec3(0.68, 0.16, 0.16), vec3(0.95, 0.38, 0.32), smoothstep(0.45, 0.0, r));
    alpha = petal * vAlpha * 0.78;
  } else {
    // Fine champagne-ivory dust mote
    float dotA = smoothstep(0.5, 0.1, r);
    col = vec3(0.92, 0.86, 0.74);
    alpha = dotA * vAlpha * vTwinkle * 0.42;
  }

  outColor = vec4(col * alpha, alpha);
}`;

function loadImage(src) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = fail;
    im.src = src;
  });
}

// Deterministic spatial hash (§1.3 ThreeUI law: never Math.random() per frame)
const hash1 = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
};

async function initScene3D() {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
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
  const partProg = link(PART_VERT, PART_FRAG);

  // Fullscreen triangle VAO for background pass
  const bgVao = gl.createVertexArray();
  gl.bindVertexArray(bgVao);
  const bgBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bgBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // Upload 3K skyline texture with mipmaps + anisotropy for crisp 1440p+ rendering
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

  // Deterministic 3D particle geometry (260 desktop, coarsened dynamically to 110 on < 640px)
  const MAX_PARTICLES = 260;
  const seeds = new Float32Array(MAX_PARTICLES * 4);
  const params = new Float32Array(MAX_PARTICLES * 2);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const r0 = hash1(i * 3.17 + 1.1);
    const r1 = hash1(i * 5.41 + 2.3);
    const r2 = hash1(i * 7.83 + 4.7);
    const r3 = hash1(i * 11.13 + 8.9);
    const r4 = hash1(i * 13.71 + 0.5);

    // Kind distribution: 52% gold embers, 14% crimson bougainvillea petals, 34% obsidian dust
    const kind = r3 < 0.52 ? 0 : (r3 < 0.66 ? 1 : 2);
    // Bias gold embers toward the right illuminated skyline & Supertree
    const x0 = kind === 0 ? -0.15 + r0 * 1.4 : (r0 * 2.5 - 1.25);
    const y0 = r1 * 2.1 - 1.05;
    const z0 = 0.5 + r2 * 1.85;

    seeds[i * 4] = x0;
    seeds[i * 4 + 1] = y0;
    seeds[i * 4 + 2] = z0;
    seeds[i * 4 + 3] = kind;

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

  const Ubg = (n) => gl.getUniformLocation(bgProg, n);
  const Up = (n) => gl.getUniformLocation(partProg, n);

  gl.useProgram(bgProg);
  gl.uniform1i(Ubg('uTex'), 0);
  gl.uniform2f(Ubg('uImgSize'), img.naturalWidth, img.naturalHeight);

  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMQ.matches;

  let dpr = 1.5;
  let particleCount = MAX_PARTICLES;
  let heroW = 1, heroH = 1, artW = 1, artH = 1, artOffX = 0, artOffY = 0;

  let targetCamX = 0, targetCamY = 0, camX = 0, camY = 0;
  let ptrX = 0.55, ptrY = 0.45, smoothPtrX = 0.55, smoothPtrY = 0.45;
  let inView = true, raf = 0;
  const t0 = performance.now();

  const renderFrame = (elapsed) => {
    const motion = reduced ? 0.0 : 1.0;

    // Pass 1: 3D depth-parallax skyline & living bay water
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2: Interactive 3D volumetric particles (premultiplied alpha blend)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(partProg);
    gl.bindVertexArray(partVao);
    gl.uniform2f(Up('uRes'), canvas.width, canvas.height);
    gl.uniform2f(Up('uCam'), camX, camY);
    gl.uniform2f(Up('uPointer'), smoothPtrX, smoothPtrY);
    gl.uniform1f(Up('uTime'), elapsed);
    gl.uniform1f(Up('uMotion'), motion);
    gl.uniform1f(Up('uDpr'), dpr);
    gl.drawArrays(gl.POINTS, 0, particleCount);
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

    // ThreeUI Canvas Craft §3 DPR caps + §5 responsive particle density
    const mobile = heroW < 640;
    dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 1.75);
    particleCount = mobile ? 110 : MAX_PARTICLES;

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
    camX += (targetCamX - camX) * 0.06;
    camY += (targetCamY - camY) * 0.06;
    smoothPtrX += (ptrX - smoothPtrX) * 0.09;
    smoothPtrY += (ptrY - smoothPtrY) * 0.09;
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
