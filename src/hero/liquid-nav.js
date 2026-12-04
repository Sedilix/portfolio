// Real liquid-glass navbar: a WebGL2 deformable meniscus shader that bends the actual
// hero artwork behind the pill with chromatic dispersion, Fresnel specular caustics,
// and spring-damped fluid indentation conforming to the cursor.
const nav = document.querySelector('.poster-nav');
const canvas = nav?.querySelector('canvas.liquid-glass-canvas');
const artEl = document.querySelector('.poster-art');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;

uniform sampler2D uBg;
uniform vec2 uRes;        // canvas physical px
uniform vec2 uPad;        // bleed padding in CSS px
uniform vec2 uNavSize;    // pill size in CSS px
uniform vec4 uBgRect;     // artEl rect in viewport px (left, top, width, height)
uniform vec2 uNavOrigin;  // canvas top-left in viewport px
uniform vec2 uBgImgSize;  // natural image width, height
uniform vec2 uCursor;     // smoothed cursor in canvas CSS px
uniform vec2 uVel;        // smoothed cursor velocity
uniform float uHover;     // 0..1 hover presence
uniform float uTime;
uniform vec3 uTrail[6];   // (x, y, energy) fluid wake points

out vec4 outColor;

// Sample the exact hero background (matching .poster-art right-center cover + #080b10 obsidian)
vec3 sampleHeroBg(vec2 vpPos) {
  vec3 obsidian = vec3(0.031, 0.043, 0.063);
  vec2 rel = vpPos - uBgRect.xy;
  if (rel.x < 0.0 || rel.y < 0.0 || rel.x > uBgRect.z || rel.y > uBgRect.w) return obsidian;

  // Compute CSS background-size: cover; background-position: right center;
  float boxAsp = uBgRect.z / max(uBgRect.w, 1.0);
  float imgAsp = uBgImgSize.x / max(uBgImgSize.y, 1.0);
  vec2 drawSize = boxAsp > imgAsp
    ? vec2(uBgRect.z, uBgRect.z / imgAsp)
    : vec2(uBgRect.w * imgAsp, uBgRect.w);
  vec2 offset = vec2(uBgRect.z - drawSize.x, (uBgRect.w - drawSize.y) * 0.5);
  vec2 uv = (rel - offset) / drawSize;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return obsidian;

  vec3 img = texture(uBg, uv).rgb;
  // Match .poster-art left feathered mask (0% -> 12%)
  float leftMask = smoothstep(0.0, uBgRect.z * 0.12, rel.x);
  return mix(obsidian, img, leftMask);
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// Smooth min / max for organic liquid union & indentation
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

// Deformable liquid pill SDF: indents around cursor & softly bulges adjacent volume
float pillSDF(vec2 cssPos) {
  vec2 center = uPad + uNavSize * 0.5;
  vec2 halfSize = uNavSize * 0.5;
  float radius = halfSize.y;
  vec2 p = cssPos - center;

  // Subtle living breath + ripple along boundary
  float breath = sin(uTime * 1.6 + p.x * 0.03) * 0.65;
  float d = sdRoundBox(p, halfSize + vec2(breath * 0.4, breath * 0.25), radius);

  if (uHover > 0.001) {
    vec2 c = uCursor - center;
    float distC = length(p - c);
    // Smooth wide-radius cursor pressure indent + gentle volume-conserving liquid bulge
    float edgeProx = exp(-pow(max(d, -12.0) / 18.0, 2.0));
    float indent = exp(-distC * distC / (38.0 * 38.0)) * 6.2 * uHover;
    float bulge = exp(-pow((distC - 46.0) / 28.0, 2.0)) * 2.1 * uHover * edgeProx;
    d += indent - bulge;

    // Gentle velocity-stretched fluid conform
    float velMag = min(length(uVel), 16.0);
    d -= exp(-distC * distC / (46.0 * 46.0)) * velMag * 0.07 * uHover;
  }

  // Soft long-wavelength wake ripples from cursor trail (no jagged high-frequency edge noise)
  for (int i = 0; i < 6; i++) {
    vec3 tr = uTrail[i];
    if (tr.z > 0.01) {
      float td = length(cssPos - tr.xy);
      d += sin(td * 0.14 - uTime * 5.2) * exp(-td * 0.038) * tr.z * 0.65;
    }
  }
  return d;
}

// Surface heightfield of the liquid glass dome + cursor dimple
float surfaceHeight(vec2 cssPos, float sdf) {
  // Convex liquid meniscus dome: steep curvature near rim, smooth plateau inside
  float edge = clamp(-sdf / 18.0, 0.0, 1.0);
  float dome = sqrt(max(1.0 - pow(1.0 - edge, 2.2), 0.0)) * 12.0;

  // Subtle organic liquid undulation
  float ripple = (sin(cssPos.x * 0.055 + uTime * 1.9) * cos(cssPos.y * 0.09 - uTime * 1.4)) * 0.45;

  // Physical concave dimple where the cursor presses into the liquid glass
  float dimple = 0.0;
  if (uHover > 0.001) {
    float dc = length(cssPos - uCursor);
    // Concave pit in the center + raised meniscus ring around cursor
    float pit = exp(-dc * dc / (24.0 * 24.0)) * 6.5;
    float ring = exp(-pow((dc - 26.0) / 14.0, 2.0)) * 2.1;
    dimple = (-pit + ring) * uHover;
  }

  // Fluid wake waves
  float wake = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 tr = uTrail[i];
    if (tr.z > 0.01) {
      float td = length(cssPos - tr.xy);
      wake += cos(td * 0.24 - uTime * 8.5) * exp(-td * 0.04) * tr.z * 1.4;
    }
  }

  return dome + ripple + dimple + wake;
}

void main() {
  vec2 cssSize = uNavSize + uPad * 2.0;
  vec2 cssPos = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y) * cssSize;

  float d = pillSDF(cssPos);

  // Soft outer drop shadow under the floating liquid pill
  float shadowD = pillSDF(cssPos - vec2(0.0, 5.0));
  float shadowA = smoothstep(14.0, -4.0, shadowD) * 0.42;

  // Gradient-normalized screen-space AA: stays subpixel-smooth even under steep deformation
  float aa = max(fwidth(d), 0.75) * 1.35;
  float mask = smoothstep(aa, -aa, d);

  if (mask < 0.001 && shadowA < 0.001) {
    outColor = vec4(0.0);
    return;
  }

  vec4 result = vec4(0.0, 0.0, 0.0, shadowA);

  if (mask > 0.001) {
    // Symmetric central-difference gradient for silky, artifact-free 3D normals
    float eps = 0.65;
    float hXm = surfaceHeight(cssPos - vec2(eps, 0.0), pillSDF(cssPos - vec2(eps, 0.0)));
    float hXp = surfaceHeight(cssPos + vec2(eps, 0.0), pillSDF(cssPos + vec2(eps, 0.0)));
    float hYm = surfaceHeight(cssPos - vec2(0.0, eps), pillSDF(cssPos - vec2(0.0, eps)));
    float hYp = surfaceHeight(cssPos + vec2(0.0, eps), pillSDF(cssPos + vec2(0.0, eps)));
    vec2 grad = vec2(hXp - hXm, hYp - hYm) / (2.0 * eps);
    vec3 N = normalize(vec3(-grad * 0.68, 1.0));
    vec3 V = vec3(0.0, 0.0, 1.0);

    // Clean optical refraction of the real hero poster behind the navbar (no neon rainbow fringe)
    vec2 vpPos = uNavOrigin + cssPos;
    vec2 refr = -N.xy * 24.0;
    vec3 bgR = sampleHeroBg(vpPos + refr * 1.015);
    vec3 bgG = sampleHeroBg(vpPos + refr * 1.000);
    vec3 bgB = sampleHeroBg(vpPos + refr * 0.985);
    vec3 refrCol = vec3(bgR.r, bgG.g, bgB.b);

    // Fresnel & thickness
    float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
    float rimBand = smoothstep(-9.0, -0.5, d);

    // Dual studio softbox specular reflections
    vec3 L1 = normalize(vec3(-0.45, -0.65, 0.72));
    vec3 L2 = normalize(vec3(0.65, 0.45, 0.62));
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    float spec1 = pow(max(dot(N, H1), 0.0), 56.0) * 0.72;
    float spec2 = pow(max(dot(N, H2), 0.0), 34.0) * 0.36;

    // Cursor-local specular glint wrapping around the indentation rim
    float cursorSpec = 0.0;
    if (uHover > 0.001) {
      vec2 toC = cssPos - uCursor;
      float dc = length(toC);
      cursorSpec = exp(-pow((dc - 20.0) / 10.0, 2.0)) * fresnel * 0.8 * uHover;
    }

    // Smoked obsidian-glass body tint + warm champagne-gold crystal meniscus rim
    vec3 glass = mix(refrCol, vec3(0.04, 0.055, 0.085), 0.56 - fresnel * 0.28);
    vec3 goldTint = vec3(0.86, 0.74, 0.52);
    vec3 crystal = vec3(0.97, 0.94, 0.88);
    glass += goldTint * fresnel * 0.24;
    glass += crystal * (spec1 + spec2 + cursorSpec);
    glass += mix(goldTint, crystal, 0.55) * rimBand * (0.28 + fresnel * 0.45);

    vec4 glassPremul = vec4(glass * mask, mask);
    result = glassPremul + result * (1.0 - mask);
  }

  outColor = result;
}`;

function loadImage(src) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = fail;
    im.src = src;
  });
}

async function initLiquidNav() {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  if (!gl) return;

  // Extract hero artwork URL from .poster-art inline style
  const bgStyle = artEl?.style.backgroundImage || '';
  const match = bgStyle.match(/url\(["']?([^"')]+)["']?\)/);
  if (!match) return;
  const bgImg = await loadImage(match[1]);

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bgImg);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const U = (n) => gl.getUniformLocation(prog, n);
  gl.uniform1i(U('uBg'), 0);
  gl.uniform2f(U('uBgImgSize'), bgImg.naturalWidth, bgImg.naturalHeight);

  const PAD = 22;
  let navW = 0, navH = 0, navLeft = 0, navTop = 0;
  let bgRect = { left: 0, top: 0, width: 1, height: 1 };

  const measure = () => {
    const nr = nav.getBoundingClientRect();
    const ar = artEl.getBoundingClientRect();
    navW = nr.width;
    navH = nr.height;
    navLeft = nr.left;
    navTop = nr.top;
    bgRect = ar;

    const dpr = Math.min((devicePixelRatio || 1) * 1.5, 3);
    const cw = Math.round((navW + PAD * 2) * dpr);
    const ch = Math.round((navH + PAD * 2) * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    gl.viewport(0, 0, cw, ch);
    gl.uniform2f(U('uRes'), cw, ch);
    gl.uniform2f(U('uPad'), PAD, PAD);
    gl.uniform2f(U('uNavSize'), navW, navH);
    gl.uniform4f(U('uBgRect'), ar.left, ar.top, ar.width, ar.height);
    gl.uniform2f(U('uNavOrigin'), nr.left - PAD, nr.top - PAD);
  };

  // Spring-damped cursor & fluid wake state
  let targetX = PAD + 100, targetY = PAD + 20;
  let curX = targetX, curY = targetY;
  let velX = 0, velY = 0;
  let targetHover = 0, hover = 0;
  const trail = Array.from({ length: 6 }, () => ({ x: 0, y: 0, e: 0 }));
  let trailIdx = 0, lastTrailT = 0;

  const links = [...nav.querySelectorAll('a')];

  addEventListener('pointermove', (e) => {
    const nr = nav.getBoundingClientRect();
    navLeft = nr.left; navTop = nr.top;
    const lx = e.clientX - (nr.left - PAD);
    const ly = e.clientY - (nr.top - PAD);
    const nearX = e.clientX >= nr.left - 24 && e.clientX <= nr.right + 24;
    const nearY = e.clientY >= nr.top - 24 && e.clientY <= nr.bottom + 24;

    if (nearX && nearY) {
      targetHover = 1;
      targetX = lx;
      targetY = ly;
      const now = performance.now();
      if (now - lastTrailT > 42) {
        trail[trailIdx] = { x: lx, y: ly, e: 1.0 };
        trailIdx = (trailIdx + 1) % trail.length;
        lastTrailT = now;
      }
      // Subtle conforming micro-displacement on individual nav links near cursor
      links.forEach((a) => {
        const ar = a.getBoundingClientRect();
        const dx = e.clientX - (ar.left + ar.width * 0.5);
        const dy = e.clientY - (ar.top + ar.height * 0.5);
        const dist = Math.hypot(dx, dy);
        const pull = Math.max(0, 1 - dist / 95);
        a.style.transform = `translate3d(${(dx * pull * 0.1).toFixed(1)}px, ${(dy * pull * 0.16).toFixed(1)}px, 0) scale(${(1 - pull * 0.035).toFixed(3)})`;
      });
    } else {
      targetHover = 0;
      links.forEach((a) => { a.style.transform = ''; });
    }
  }, { passive: true });

  addEventListener('pointerleave', () => {
    targetHover = 0;
    links.forEach((a) => { a.style.transform = ''; });
  });

  const t0 = performance.now();
  let raf = 0;
  const trailFlat = new Float32Array(18);

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    // Keep bgRect synced during scroll
    const nr = nav.getBoundingClientRect();
    const ar = artEl.getBoundingClientRect();
    gl.uniform4f(U('uBgRect'), ar.left, ar.top, ar.width, ar.height);
    gl.uniform2f(U('uNavOrigin'), nr.left - PAD, nr.top - PAD);

    // Critically-damped spring follow for silky viscous liquid response
    const ax = (targetX - curX) * 0.18;
    const ay = (targetY - curY) * 0.18;
    velX = velX * 0.72 + ax;
    velY = velY * 0.72 + ay;
    curX += velX;
    curY += velY;
    hover += (targetHover - hover) * 0.12;

    for (let i = 0; i < 6; i++) {
      trail[i].e *= 0.94;
      trailFlat[i * 3] = trail[i].x;
      trailFlat[i * 3 + 1] = trail[i].y;
      trailFlat[i * 3 + 2] = trail[i].e;
    }

    gl.uniform2f(U('uCursor'), curX, curY);
    gl.uniform2f(U('uVel'), velX, velY);
    gl.uniform1f(U('uHover'), hover);
    gl.uniform1f(U('uTime'), (now - t0) / 1000);
    gl.uniform3fv(U('uTrail'), trailFlat);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  new ResizeObserver(measure).observe(nav);
  addEventListener('resize', measure, { passive: true });
  measure();
  nav.classList.add('liquid-live');
  raf = requestAnimationFrame(frame);

  new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf);
    if (e.isIntersecting) raf = requestAnimationFrame(frame);
  }).observe(nav);
}

if (nav && canvas && artEl && !still) {
  initLiquidNav().catch((e) => {
    console.warn('liquid-nav:', e);
    nav.classList.remove('liquid-live');
  });
}
