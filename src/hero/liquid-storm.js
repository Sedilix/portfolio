// Liquid glass against a storm, as a real fluid: a GPU fluid simulation (velocity, pressure, vorticity, advection)
// carries a field of glass; invisible emitters pour it along slow paths so it flows into ribbons and loops that
// curl, merge and break into droplets, and the cursor pushes and feeds it. The glass is drawn clear: you see it
// by how it bends the storm behind it, by sharp white highlights, and by a faint colour fringe at its edges.
// Plain WebGL2, no library. Any <canvas data-liquid> gets one; a [data-liquid-text] in its host is painted into the storm so the
// glass bends it. Renders only on screen. Reduced motion: the simulation runs ahead silently and one frame is drawn.
import { lightning, thunder } from './lightning.js';

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const BASE = `#version 300 es
precision highp float;
in vec2 a;
uniform vec2 texel;
out vec2 vUv, vL, vR, vT, vB;
void main() {
  vUv = a * .5 + .5;
  vL = vUv - vec2(texel.x, 0.); vR = vUv + vec2(texel.x, 0.);
  vT = vUv + vec2(0., texel.y); vB = vUv - vec2(0., texel.y);
  gl_Position = vec4(a, 0., 1.);
}`;
const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv, vL, vR, vT, vB;
out vec4 o;
`;
const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.02 + 17.3; a *= .5; } return v; }
`;

const SHADERS = {
  splat: `uniform sampler2D uTarget; uniform float aspect, radius; uniform vec3 color; uniform vec2 point;
    void main() { vec2 p = vUv - point; p.x *= aspect; o = vec4(texture(uTarget, vUv).xyz + exp(-dot(p, p) / radius) * color, 1.); }`,
  advect: `uniform sampler2D uVelocity, uSource; uniform vec2 velTexel; uniform float dt, dissipation;
    void main() { vec2 c = vUv - dt * texture(uVelocity, vUv).xy * velTexel; o = vec4(dissipation * texture(uSource, c).xyz, 1.); }`,
  curl: `uniform sampler2D uVelocity;
    void main() { float L = texture(uVelocity, vL).y, R = texture(uVelocity, vR).y, T = texture(uVelocity, vT).x, B = texture(uVelocity, vB).x;
      o = vec4(.5 * (R - L - T + B), 0., 0., 1.); }`,
  vorticity: `uniform sampler2D uVelocity, uCurl; uniform float curl, dt;
    void main() {
      float L = texture(uCurl, vL).x, R = texture(uCurl, vR).x, T = texture(uCurl, vT).x, B = texture(uCurl, vB).x, C = texture(uCurl, vUv).x;
      vec2 f = .5 * vec2(abs(T) - abs(B), abs(R) - abs(L)); f /= length(f) + 1e-4; f *= curl * C; f.y *= -1.;
      o = vec4(clamp(texture(uVelocity, vUv).xy + f * dt, -1000., 1000.), 0., 1.); }`,
  divergence: `uniform sampler2D uVelocity;
    void main() {
      float L = texture(uVelocity, vL).x, R = texture(uVelocity, vR).x, T = texture(uVelocity, vT).y, B = texture(uVelocity, vB).y;
      vec2 C = texture(uVelocity, vUv).xy;
      if (vL.x < 0.) L = -C.x; if (vR.x > 1.) R = -C.x; if (vT.y > 1.) T = -C.y; if (vB.y < 0.) B = -C.y;
      o = vec4(.5 * (R - L + T - B), 0., 0., 1.); }`,
  blur: `uniform sampler2D uTexture; uniform vec2 dir;
    void main() {
      o = texture(uTexture, vUv) * .227 + (texture(uTexture, vUv + dir * 1.385) + texture(uTexture, vUv - dir * 1.385)) * .316
        + (texture(uTexture, vUv + dir * 3.231) + texture(uTexture, vUv - dir * 3.231)) * .07; }`,
  fade: `uniform sampler2D uTexture; uniform float value; void main() { o = value * texture(uTexture, vUv); }`,
  pressure: `uniform sampler2D uPressure, uDivergence;
    void main() {
      float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x, T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
      o = vec4((L + R + B + T - texture(uDivergence, vUv).x) * .25, 0., 0., 1.); }`,
  gradient: `uniform sampler2D uPressure, uVelocity;
    void main() {
      float L = texture(uPressure, vL).x, R = texture(uPressure, vR).x, T = texture(uPressure, vT).x, B = texture(uPressure, vB).x;
      o = vec4(texture(uVelocity, vUv).xy - vec2(R - L, T - B), 0., 1.); }`,

  // the storm: domain-warped clouds, lit from above so their tops glow against a near-black sky
  storm: NOISE + `uniform float aspect, time, flash; uniform vec2 flashAt;
    float cloud(vec2 p) {
      float t = time * .018;
      vec2 q = vec2(fbm(p + vec2(t, 0.)), fbm(p + vec2(5.2, 1.3) - vec2(t * .7, 0.)));
      return fbm(p + 1.1 * q);
    }
    void main() {
      vec2 p = vec2(vUv.x * aspect, vUv.y) * 1.4 / min(aspect, 1.);   // clouds keep their size on tall screens
      float c = cloud(p) + .3 * (.5 - vUv.y);                            // cloud banks gather low
      float above = cloud(p + vec2(.02, .1)) + .3 * (.4 - vUv.y);       // cloud between here and the light
      float body = smoothstep(.5, .56, c);                               // crisp billow edges
      float shade = smoothstep(.46, .7, above);                          // shadowed bellies, lit tops
      vec3 sky = mix(vec3(.12, .125, .14), vec3(.44, .45, .48), smoothstep(.1, 1., vUv.y));
      sky += (fbm(p * .7 + vec2(time * .01, 0.)) - .5) * .14;            // soft haze in the sky
      vec3 bank = mix(vec3(.82, .83, .86), vec3(.05, .055, .065), shade);
      bank *= .75 + .25 * smoothstep(.56, .8, c);                        // thin edges let the sky through
      vec3 col = mix(sky, bank, body);
      col *= .55 + .45 * smoothstep(.02, .62, vUv.y);                     // a dark ground under the headline
      col += flash * vec3(.5, .55, .7) * (.3 + body) * smoothstep(.95, .05, distance(vUv, flashAt));
      o = vec4(col, 1.);
    }`,

  // the glass, drawn from the fluid's glass field: clear, refracting, with sharp highlights
  display: `uniform sampler2D uDye, uSoft, uStorm, uText, uBolt; uniform vec2 softTexel; uniform float hasText, bolt, res;
    vec3 behind(vec2 uv) {
      vec3 c = texture(uStorm, uv).rgb;
      if (bolt > 0.) c += texture(uBolt, vec2(uv.x, 1. - uv.y)).rgb * 1.4;   // lightning, in the sky behind the glass
      return hasText > .5 ? mix(c, vec3(.92), texture(uText, vec2(uv.x, 1. - uv.y)).a) : c;
    }
    const float TH = .14;
    float H(vec2 uv) {
      float s = texture(uSoft, uv).r;
      float inside = smoothstep(TH, TH + .3, s);
      return inside * .9 + smoothstep(TH + .35, TH + .9, s) * .1 * smoothstep(.2, 1.6, texture(uDye, uv).r);
    }
    void main() {
      float s = texture(uSoft, vUv).r;
      float w = fwidth(s) * .8 + 1e-4;
      float mask = smoothstep(TH - w, TH + w, s);                        // a smooth, crisp liquid contour
      vec3 col = behind(vUv);
      if (mask > 0.) {
        vec2 e = softTexel * 2.5 * res;                                  // same physical size at any resolution
        vec2 g = vec2(H(vUv + vec2(e.x, 0.)) - H(vUv - vec2(e.x, 0.)), H(vUv + vec2(0., e.y)) - H(vUv - vec2(0., e.y)));
        vec3 n = normalize(vec3(-g * 4.5, 1.));
        float slope = 1. - n.z;
        vec2 off = n.xy * .06;
        vec3 refr = vec3(behind(vUv - off).r, behind(vUv - off * 1.07).g, behind(vUv - off * 1.14).b);
        float fres = pow(slope, 1.2);
        vec3 film = .5 + .5 * cos(6.2832 * (slope * 3. + s * .6 + vec3(0., .33, .67)));
        vec3 glass = refr * (1. - .42 * smoothstep(.5, .95, slope))      // dark rims where light reflects inward
                   + film * smoothstep(.15, .5, slope) * (1. - smoothstep(.6, .9, slope)) * .07;
        vec3 R = reflect(vec3(0., 0., -1.), n);
        glass += smoothstep(.55, .9, texture(uStorm, clamp(vUv + R.xy * .35, 0., 1.)).r) * fres * .6;   // the storm, reflected
        vec3 h1 = normalize(vec3(-.55, .8, 1.2)), h2 = normalize(vec3(.7, -.4, 1.3));
        float spec = smoothstep(.97, .992, dot(n, h1)) * 1.1 + smoothstep(.975, .995, dot(n, h2)) * .5;
        glass += spec;
        if (bolt > 0.) glass += texture(uBolt, vec2(vUv.x, 1. - vUv.y)).rgb * .35;   // the glass catches its light
        col = mix(col, glass, mask);
      }
      vec2 v = vUv - .5;
      col *= 1. - .25 * dot(v, v) * 1.6;
      o = vec4(col, 1.);
    }`,
};

function start(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return;           // the CSS backdrop stays
  gl.getExtension('OES_texture_float_linear');

  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const vert = compile(gl.VERTEX_SHADER, BASE);
  const progs = Object.fromEntries(Object.entries(SHADERS).map(([k, src]) => {
    const p = gl.createProgram();
    gl.attachShader(p, vert); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, HEAD + src));
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return [k, { p, u }];
  }));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const fbo = (w, h) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f, w, h, texel: [1 / w, 1 / h] };
  };
  const pair = (w, h) => { let a = fbo(w, h), b = fbo(w, h); return { get read() { return a; }, get write() { return b; }, swap() { [a, b] = [b, a]; }, texel: a.texel }; };
  const use = (name) => { const pr = progs[name]; gl.useProgram(pr.p); return pr.u; };
  const tex = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); return unit; };
  const blit = (target) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
    gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  // the headline, painted into a texture so the glass bends it: drawn exactly where the page lays out its own
  // (transparent) copy, line by line, so the two always match at any screen size and whatever sits around it
  const lineEls = [...(canvas.closest('[data-liquid-host]') ?? document).querySelectorAll('[data-liquid-text] > span')];
  const text = lineEls.length > 0;
  const textTex = gl.createTexture();
  const paintText = () => {
    if (!text) return;
    const c = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
    const x = c.getContext('2d'), box = canvas.getBoundingClientRect(), k = canvas.width / box.width;
    const css = getComputedStyle(lineEls[0]);
    x.font = `${css.fontWeight} ${parseFloat(css.fontSize) * k}px ${css.fontFamily}`;
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    for (const el of lineEls) {
      const r = el.getBoundingClientRect(), line = el.textContent.toUpperCase();
      const ascent = x.measureText(line).fontBoundingBoxAscent;            // the line box starts one ascent above the baseline
      x.fillText(line, (r.left - box.left) * k, (r.top - box.top) * k + ascent);
    }
    tex(2, textTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  };

  // lightning: a real-time stepped-leader simulation (./lightning.js), uploaded as a texture while a flash lives
  const sky = lightning(), boom = thunder(), boltTex = gl.createTexture();
  let bolt = 0, shake = 0;
  const uploadBolt = () => {
    tex(4, boltTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);              // additive light: keep the colour as emitted
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sky.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };

  let res = 1, vel, dye, soft, pressure, div, curlF, storm, aspect = 1;
  const size = () => {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.max(2, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(2, Math.round(canvas.clientHeight * dpr));
    aspect = canvas.width / canvas.height;
    const sim = (n) => (aspect >= 1 ? [Math.round(n * aspect), n] : [n, Math.round(n / aspect)]);   // n on the short side
    // the glass field gets sharper on big and dense screens; res keeps blur and slopes the same physical size
    const short = Math.min(canvas.width, canvas.height), base = innerWidth < 720 ? 420 : 640;
    const dyeShort = Math.round(Math.max(base, Math.min(1024, short * 0.62)));
    res = dyeShort / base;
    const [sw, sh] = sim(144), [dw, dh] = sim(dyeShort);
    vel = pair(sw, sh); pressure = pair(sw, sh); div = fbo(sw, sh); curlF = fbo(sw, sh);
    dye = pair(dw, dh); soft = pair(Math.round(dw / 2), Math.round(dh / 2));
    storm = fbo(canvas.width, canvas.height);
    sky.resize(canvas.clientWidth, canvas.clientHeight, canvas.width);    // full device resolution, never upscaled
    paintText();
  };

  const splat = (x, y, dx, dy, amount, radius) => {
    radius *= Math.min(aspect, 1) ** 2;
    let u = use('splat');
    gl.uniform1i(u.uTarget, tex(0, vel.read.t)); gl.uniform1f(u.aspect, aspect);
    gl.uniform2f(u.point, x, y); gl.uniform3f(u.color, dx, dy, 0); gl.uniform1f(u.radius, radius);
    blit(vel.write); vel.swap();
    if (amount > 0) { gl.uniform1i(u.uTarget, tex(0, dye.read.t)); gl.uniform3f(u.color, amount, 0, 0); gl.uniform1f(u.radius, radius * 0.7); blit(dye.write); dye.swap(); }
  };

  const step = (dt) => {
    let u = use('curl'); gl.uniform2fv(u.texel, vel.texel); gl.uniform1i(u.uVelocity, tex(0, vel.read.t)); blit(curlF);
    u = use('vorticity'); gl.uniform2fv(u.texel, vel.texel); gl.uniform1i(u.uVelocity, tex(0, vel.read.t)); gl.uniform1i(u.uCurl, tex(1, curlF.t));
    gl.uniform1f(u.curl, 8); gl.uniform1f(u.dt, dt); blit(vel.write); vel.swap();
    u = use('divergence'); gl.uniform2fv(u.texel, vel.texel); gl.uniform1i(u.uVelocity, tex(0, vel.read.t)); blit(div);
    u = use('fade'); gl.uniform1i(u.uTexture, tex(0, pressure.read.t)); gl.uniform1f(u.value, 0.8); blit(pressure.write); pressure.swap();
    u = use('pressure'); gl.uniform2fv(u.texel, vel.texel); gl.uniform1i(u.uDivergence, tex(0, div.t));
    for (let i = 0; i < 20; i++) { gl.uniform1i(u.uPressure, tex(1, pressure.read.t)); blit(pressure.write); pressure.swap(); }
    u = use('gradient'); gl.uniform2fv(u.texel, vel.texel); gl.uniform1i(u.uPressure, tex(0, pressure.read.t)); gl.uniform1i(u.uVelocity, tex(1, vel.read.t)); blit(vel.write); vel.swap();
    u = use('advect'); gl.uniform2fv(u.texel, vel.texel); gl.uniform2fv(u.velTexel, vel.texel); gl.uniform1f(u.dt, dt);
    gl.uniform1i(u.uVelocity, tex(0, vel.read.t)); gl.uniform1i(u.uSource, tex(1, vel.read.t)); gl.uniform1f(u.dissipation, 0.997); blit(vel.write); vel.swap();
    gl.uniform2fv(u.texel, dye.texel);
    gl.uniform1i(u.uVelocity, tex(0, vel.read.t)); gl.uniform1i(u.uSource, tex(1, dye.read.t)); gl.uniform1f(u.dissipation, 0.998); blit(dye.write); dye.swap();
  };

  // Four invisible emitters pour glass above the headline, in pulses, so it forms ribbons that break into drops.
  // Procedural: every visit draws its own frequencies and phases (two incommensurate waves per axis), so the
  // paths and timing never repeat and no two visits look alike.
  const r = (a, b) => a + Math.random() * (b - a), P = 6.2832;
  const emitters = [0, 1, 2, 3].map(() => ({
    fx: [r(0.12, 0.3), r(0.31, 0.6)], fy: [r(0.1, 0.25), r(0.27, 0.5)], px: [r(0, P), r(0, P)], py: [r(0, P), r(0, P)],
    fp: r(0.42, 0.85), pp: r(0, P), last: null,
  }));
  const wave = (f, p, t) => 0.72 * Math.sin(t * f[0] + p[0]) + 0.28 * Math.sin(t * f[1] + p[1]);
  const emit = (t) => emitters.forEach((e) => {
    const x = 0.5 + 0.4 * wave(e.fx, e.px, t), y = 0.62 + 0.27 * wave(e.fy, e.py, t);
    if (e.last) {
      const pulse = Math.max(0, Math.sin(t * e.fp + e.pp)) ** 2;
      splat(x, y, (x - e.last[0]) * 1300, (y - e.last[1]) * 1300, 0.45 * pulse * Math.min(1, aspect), 0.005);
    }
    e.last = [x, y];
  });

  let mouse = null, raf = 0, t = 0, flash = 0, flashAt = [0.72, 0.78], nextFlash = 4, frame = 0;
  const t0 = Math.random() * 600;                                          // the storm starts somewhere new each visit
  const host = canvas.closest('[data-liquid-host]') ?? canvas.parentElement;
  host.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const m = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
    if (mouse) {
      const dx = m[0] - mouse[0], dy = m[1] - mouse[1];
      if (dx || dy) splat(m[0], m[1], dx * 4200, dy * 4200, Math.min(0.4, Math.hypot(dx, dy) * 14), 0.0032);
    }
    mouse = m;
  }, { passive: true });
  host.addEventListener('pointerleave', () => { mouse = null; });
  host.addEventListener('pointerdown', (e) => {                           // a click: lightning strikes there
    if (still || e.target.closest('[data-knob], a, button, input, iframe')) return;
    boom.warm?.();
    const r = canvas.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = 1 - (e.clientY - r.top) / r.height;
    sky.strike(u, v).onStroke = (s) => {
      boom.play(u * 2 - 1, s.strokes, s, canvas.clientWidth, canvas.clientHeight);
      shake = 1;
      for (let i = 0; i < 8; i++) { const a = i * 0.785; splat(u, v, Math.cos(a) * 700, Math.sin(a) * 700, 0, 0.0025); }   // the shock pushes the glass
    };
  });

  // the thunder volume knob, if the page has one: drag (up or right raises it), scroll, arrow keys; double-click mutes
  const knob = host.querySelector('[data-knob]');
  if (knob) {
    const fill = knob.querySelector('[data-knob-fill]'), label = knob.querySelector('[data-knob-val]');
    let vol = 0.5;
    try { const saved = localStorage.getItem('thunder-volume'); if (saved !== null) vol = +saved; } catch {}
    const set = (v) => {
      vol = Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
      knob.style.setProperty('--v', vol); knob.setAttribute('aria-valuenow', String(Math.round(vol * 100)));
      knob.setAttribute('aria-valuetext', vol ? `${Math.round(vol * 100)}%` : 'muted');
      fill.setAttribute('stroke-dasharray', `${(207.3 * vol).toFixed(1)} 276.5`);
      label.textContent = vol ? String(Math.round(vol * 100)) : 'OFF';
      boom.setVolume(vol);
      try { localStorage.setItem('thunder-volume', String(vol)); } catch {}
    };
    let drag = null, before = 0.5, hoverAt = 0;
    const end = (e) => {
      if (!drag) return;
      if (e?.pointerId !== undefined && knob.hasPointerCapture(e.pointerId)) knob.releasePointerCapture(e.pointerId);
      drag = null; knob.classList.remove('grabbing'); document.documentElement.classList.remove('knob-grabbing');
    };
    knob.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation(); knob.focus({ preventScroll: true });
      knob.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, v: vol };
      knob.classList.add('grabbing'); document.documentElement.classList.add('knob-grabbing');
    });
    knob.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!(e.buttons & 1)) return end(e);                                // the button came up somewhere we never heard about
      set(drag.v + ((drag.y - e.clientY) + (e.clientX - drag.x)) / 180);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => knob.addEventListener(t, end));
    addEventListener('blur', () => end());
    knob.addEventListener('dragstart', (e) => e.preventDefault());
    knob.addEventListener('dblclick', () => { if (vol) { before = vol; set(0); } else set(before || 0.5); });
    knob.addEventListener('pointerenter', () => { hoverAt = performance.now(); });
    knob.addEventListener('wheel', (e) => {
      if (performance.now() - hoverAt < 350) return;                     // just passing over while scrolling the page
      e.preventDefault();
      set(vol - (e.deltaMode ? e.deltaY * 16 : e.deltaY) / 900);         // smooth on trackpads, sensible on wheels
    }, { passive: false });
    knob.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05, PageUp: 0.2, PageDown: -0.2 }[e.key];
      if (step) { e.preventDefault(); set(vol + step); }
      if (e.key === 'Home') set(0); if (e.key === 'End') set(1);
    });
    set(vol);
  }

  const drawStorm = () => {
    const u = use('storm');
    gl.uniform2fv(u.texel, storm.texel); gl.uniform1f(u.aspect, aspect); gl.uniform1f(u.time, t + t0);
    gl.uniform1f(u.flash, flash * (0.6 + 0.4 * Math.sin(t * 38))); gl.uniform2fv(u.flashAt, flashAt);
    blit(storm);
  };
  const display = () => {
    let u = use('blur');
    const k = 3.0 * res;                                                  // blur spread, in soft-field texels
    gl.uniform2fv(u.texel, soft.texel);
    gl.uniform1i(u.uTexture, tex(0, dye.read.t)); gl.uniform2f(u.dir, soft.texel[0] * k, 0); blit(soft.write); soft.swap();
    gl.uniform1i(u.uTexture, tex(0, soft.read.t)); gl.uniform2f(u.dir, 0, soft.texel[1] * k); blit(soft.write); soft.swap();
    u = use('display');
    gl.uniform2fv(u.texel, dye.texel); gl.uniform2fv(u.softTexel, soft.texel);
    gl.uniform1i(u.uDye, tex(0, dye.read.t)); gl.uniform1i(u.uSoft, tex(3, soft.read.t)); gl.uniform1i(u.uStorm, tex(1, storm.t));
    if (text) gl.uniform1i(u.uText, tex(2, textTex));
    gl.uniform1f(u.hasText, text ? 1 : 0); gl.uniform1f(u.res, res);
    gl.uniform1f(u.bolt, bolt); if (bolt > 0) gl.uniform1i(u.uBolt, tex(4, boltTex));
    blit(null);
  };
  const tick = (dt) => {
    t += dt;
    emit(t);
    step(dt);
    if (t > nextFlash) { flash = 1; flashAt = [0.15 + Math.random() * 0.7, 0.6 + Math.random() * 0.35]; nextFlash = t + 6 + Math.random() * 10; }
    if (sky.active || bolt) {
      const r = sky.draw(dt);
      uploadBolt(); bolt = r.active ? 1 : 0;
      if (r.flashAt) { flash = Math.max(flash, r.flash); flashAt = r.flashAt; }  // the strike lights the clouds from inside
    }
    if (shake > 0.01) { shake *= 0.82; canvas.style.transform = `translate(${(Math.random() - 0.5) * 6 * shake}px, ${(Math.random() - 0.5) * 6 * shake}px)`; }
    else if (shake) { shake = 0; canvas.style.transform = ''; }
    flash *= 0.9;
    if (frame++ % 2 === 0 || flash > 0.05) drawStorm();
  };
  let last = 0;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - (last || now)) / 1000, 1 / 30) || 1 / 60;
    last = now;
    tick(dt);
    display();
  };

  new ResizeObserver(() => { size(); for (let i = 0; i < 90; i++) tick(1 / 60); drawStorm(); display(); }).observe(canvas);
  size();
  for (let i = 0; i < (still ? 360 : 120); i++) tick(1 / 60);             // start with the glass already flowing
  drawStorm(); display();
  host.classList.add('liquid-live');
  if (still) return;
  new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); raf = 0; last = 0; if (e.isIntersecting) raf = requestAnimationFrame(loop); }).observe(canvas);
}

document.fonts.ready.then(() => document.querySelectorAll('canvas[data-liquid]').forEach((c) => { try { start(c); } catch (e) { console.warn('liquid:', e); } }));
