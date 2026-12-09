// Liquid glass against a storm, as a real fluid: a GPU fluid simulation (velocity, pressure, vorticity, advection)
// carries a field of glass; invisible emitters pour it along slow paths so it flows into ribbons and loops that
// curl, merge and break into droplets, and the cursor pushes and feeds it. The glass is drawn clear: you see it
// by how it bends the storm behind it, by sharp white highlights, and by a faint colour fringe at its edges.
// Plain WebGL2, no library. Any <canvas data-liquid> gets one; data-text paints that line into the storm so the
// glass bends it. Renders only on screen. Reduced motion: the simulation runs ahead silently and one frame is drawn.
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
  display: `uniform sampler2D uSoft, uWide, uStorm, uText, uBolt; uniform vec2 softTexel; uniform float hasText, bolt;
    vec3 behind(vec2 uv) {
      vec3 c = texture(uStorm, uv).rgb;
      return hasText > .5 ? mix(c, vec3(.92), texture(uText, vec2(uv.x, 1. - uv.y)).a) : c;
    }
    const float TH = .14;
    float H(vec2 uv) {                                                   // a smooth body with a crisp rim
      float a = texture(uSoft, uv).r, b = texture(uWide, uv).r;
      return .4 * a / (a + .12) + .6 * b / (b + .12);
    }
    void main() {
      float s = texture(uSoft, vUv).r;
      float w = fwidth(s) * .8 + 1e-4;
      float mask = smoothstep(TH - w, TH + w, s);                        // a smooth, crisp liquid contour
      vec3 col = behind(vUv);
      if (mask > 0.) {
        vec2 e = softTexel * 2.;
        vec2 g = vec2(H(vUv + vec2(e.x, 0.)) - H(vUv - vec2(e.x, 0.)), H(vUv + vec2(0., e.y)) - H(vUv - vec2(0., e.y)));
        vec3 n = normalize(vec3(-g * 6., 1.));
        float slope = 1. - n.z;
        vec2 off = n.xy * .06;
        vec3 refr = vec3(behind(vUv - off).r, behind(vUv - off * 1.07).g, behind(vUv - off * 1.14).b);
        float fres = pow(slope, 1.2);
        vec3 film = .5 + .5 * cos(6.2832 * (slope * 2.5 + vec3(0., .33, .67)));
        vec3 glass = refr * (1. - .38 * smoothstep(.45, .95, slope))      // darker rims where light reflects inward
                   + film * smoothstep(.2, .55, slope) * (1. - smoothstep(.6, .9, slope)) * .05;
        vec3 R = reflect(vec3(0., 0., -1.), n);
        glass += smoothstep(.3, 1., texture(uStorm, clamp(vUv + R.xy * .35, 0., 1.)).r) * fres * .45;   // the storm, reflected
        vec3 h1 = normalize(vec3(-.55, .8, 1.2)), h2 = normalize(vec3(.7, -.4, 1.3));
        float d1 = max(dot(n, h1), 0.), d2 = max(dot(n, h2), 0.);
        float spec = pow(d1, 60.) * .5 + pow(d1, 360.) * 1.6 + pow(d2, 140.) * .45;   // glossy: a soft sheen around a hot core
        glass += 1.5 * spec / (1. + spec);
        if (bolt > 0.) glass += texture(uBolt, vec2(vUv.x - off.x * .6, 1. - vUv.y + off.y * .6)).a * bolt * vec3(.78, .87, 1.) * 1.9;   // lightning caught in the glass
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

  // the headline, painted into a texture so the glass bends it
  const text = canvas.dataset.text;
  const textTex = gl.createTexture();
  const paintText = () => {
    if (!text) return;
    const c = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
    const x = c.getContext('2d'), lines = text.split('|');
    const font = (px) => `400 ${Math.round(px)}px Anton, Impact, sans-serif`;
    x.font = font(100);                                                   // fit the longest line to the width
    const widest = Math.max(...lines.map((l) => x.measureText(l.trim().toUpperCase()).width));
    const size = Math.min(c.height * 0.12, c.width / 11.5, (c.width * 0.88 * 100) / widest);
    x.fillStyle = '#fff'; x.font = font(size);
    lines.forEach((l, i) => x.fillText(l.trim().toUpperCase(), c.width * 0.06, c.height * 0.86 - (lines.length - 1 - i) * size * 1.05));
    tex(2, textTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  };

  // lightning: branching bolts drawn on a small 2D canvas, shown only inside the glass
  const boltC = document.createElement('canvas'), bx = boltC.getContext('2d'), boltTex = gl.createTexture();
  let bolt = 0, boltAt = null, boltRedraw = 0;
  const branch = (x, y, a, len, w, depth) => {
    const steps = 16, l = len / steps, pts = [[x, y]];
    for (let i = 0; i < steps; i++) {
      a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]);
      if (depth < 3 && Math.random() < 0.13) branch(x, y, a + (Math.random() - 0.5) * 1.8, len * (0.25 + Math.random() * 0.4), w * 0.6, depth + 1);
    }
    for (const [width, alpha] of [[w * 7, 0.12], [w * 2.6, 0.35], [w, 1]]) {   // glow, halo, core
      bx.globalAlpha = alpha; bx.lineWidth = width; bx.beginPath();
      pts.forEach(([px, py], i) => (i ? bx.lineTo(px, py) : bx.moveTo(px, py))); bx.stroke();
    }
  };
  const drawBolts = () => {
    const W = boltC.width, H = boltC.height, x = boltAt[0] * W, y = (1 - boltAt[1]) * H;
    bx.clearRect(0, 0, W, H); bx.strokeStyle = '#fff'; bx.lineCap = bx.lineJoin = 'round';
    const n = 5 + Math.floor(Math.random() * 4), a0 = Math.random() * 6.2832;
    for (let i = 0; i < n; i++) branch(x, y, a0 + (i / n) * 6.2832 + (Math.random() - 0.5) * 0.6, Math.hypot(W, H) * (0.14 + Math.random() * 0.22), Math.max(1.2, W / 700), 0);
    tex(4, boltTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, boltC);
  };

  let vel, dye, soft, wide, pressure, div, curlF, storm, aspect = 1;
  const size = () => {
    const dpr = Math.min(devicePixelRatio, 1.5) * (innerWidth < 720 ? 0.85 : 1);
    canvas.width = Math.max(2, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(2, Math.round(canvas.clientHeight * dpr));
    aspect = canvas.width / canvas.height;
    const sim = (n) => (aspect >= 1 ? [Math.round(n * aspect), n] : [n, Math.round(n / aspect)]);   // n on the short side
    const [sw, sh] = sim(144), [dw, dh] = sim(innerWidth < 720 ? 420 : 640);
    vel = pair(sw, sh); pressure = pair(sw, sh); div = fbo(sw, sh); curlF = fbo(sw, sh);
    dye = pair(dw, dh); soft = pair(Math.round(dw / 2), Math.round(dh / 2)); wide = pair(soft.read.w, soft.read.h);
    storm = fbo(Math.round(canvas.width / 2), Math.round(canvas.height / 2));
    boltC.width = Math.round(canvas.width / 2); boltC.height = Math.round(canvas.height / 2);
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

  // Procedural, never the same twice: four invisible emitters wander on random smooth-noise paths above the headline,
  // switching on and off at random, each pour a random size; now and then a stray drop lands somewhere.
  const rand = Math.random;
  const wander = () => {                                                  // 1D value noise from a fresh random table
    const v = Array.from({ length: 256 }, rand);
    const at = (u) => { const i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f); return v[i & 255] + (v[(i + 1) & 255] - v[i & 255]) * s; };
    return (u) => Math.tanh((at(u) * 0.6 + at(u * 1.7 + 91) * 0.4 - 0.5) * 3);   // soft-limited, so it never parks at an edge
  };
  const emitters = Array.from({ length: 4 }, () => ({ wx: wander(), wy: wander(), speed: 0.16 + rand() * 0.16, on: rand() < 0.5, until: rand() * 3, env: 0, size: 1, last: null }));
  let nextDrop = 2 + rand() * 4;
  const emit = (t, dt) => {
    emitters.forEach((e) => {
      const u = t * e.speed, x = 0.5 + 0.45 * e.wx(u), y = 0.64 + 0.3 * e.wy(u);
      if (t > e.until) { e.on = !e.on; e.until = t + (e.on ? 0.6 + rand() * 2 : 1.5 + rand() * 5); e.size = 0.5 + rand() * 0.5; }
      e.env += ((e.on ? 1 : 0) - e.env) * Math.min(1, dt * 2.5);           // pours fade in and out
      if (e.last && e.env > 0.01) splat(x, y, (x - e.last[0]) * 1300, (y - e.last[1]) * 1300, 0.38 * e.env * Math.min(1, aspect), 0.005 * e.size);
      e.last = [x, y];
    });
    if (t > nextDrop) {
      const a = rand() * 6.2832, f = 140 + rand() * 260;
      splat(0.1 + rand() * 0.8, 0.45 + rand() * 0.5, Math.cos(a) * f, Math.sin(a) * f, 0.25 + rand() * 0.35, 0.002 + rand() * 0.003);
      nextDrop = t + 2.5 + rand() * 6;
    }
  };

  let mouse = null, raf = 0, t = 0, flash = 0, flashAt = [0.72, 0.78], nextFlash = 4, frame = 0;
  const t0 = rand() * 600;                                                  // the storm starts somewhere new each visit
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
  host.addEventListener('pointerdown', (e) => {                           // a click strikes: lightning through the glass
    if (still) return;
    const r = canvas.getBoundingClientRect();
    boltAt = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
    splat(boltAt[0], boltAt[1], 0, 0, 0.7, 0.004);                       // a fresh puff of glass to catch it
    bolt = 1; boltRedraw = 0; flash = 1; flashAt = [boltAt[0], boltAt[1]];
  });

  const drawStorm = () => {
    const u = use('storm');
    gl.uniform2fv(u.texel, storm.texel); gl.uniform1f(u.aspect, aspect); gl.uniform1f(u.time, t + t0);
    gl.uniform1f(u.flash, flash * (0.6 + 0.4 * Math.sin(t * 38))); gl.uniform2fv(u.flashAt, flashAt);
    blit(storm);
  };
  const display = () => {
    let u = use('blur');
    const k = 3.0;                                                        // blur spread, in soft-field texels
    gl.uniform2fv(u.texel, soft.texel);
    gl.uniform1i(u.uTexture, tex(0, dye.read.t)); gl.uniform2f(u.dir, soft.texel[0] * k, 0); blit(soft.write); soft.swap();
    gl.uniform1i(u.uTexture, tex(0, soft.read.t)); gl.uniform2f(u.dir, 0, soft.texel[1] * k); blit(soft.write); soft.swap();
    gl.uniform1i(u.uTexture, tex(0, soft.read.t)); gl.uniform2f(u.dir, soft.texel[0] * k, 0); blit(wide.write); wide.swap();   // wider still, for the surface
    gl.uniform1i(u.uTexture, tex(0, wide.read.t)); gl.uniform2f(u.dir, 0, soft.texel[1] * k); blit(wide.write); wide.swap();
    u = use('display');
    gl.uniform2fv(u.texel, dye.texel); gl.uniform2fv(u.softTexel, soft.texel);
    gl.uniform1i(u.uSoft, tex(3, soft.read.t)); gl.uniform1i(u.uWide, tex(0, wide.read.t)); gl.uniform1i(u.uStorm, tex(1, storm.t));
    if (text) gl.uniform1i(u.uText, tex(2, textTex));
    gl.uniform1f(u.hasText, text ? 1 : 0);
    gl.uniform1f(u.bolt, bolt * (0.7 + 0.3 * Math.random())); if (bolt > 0) gl.uniform1i(u.uBolt, tex(4, boltTex));
    blit(null);
  };
  const tick = (dt) => {
    t += dt;
    emit(t, dt);
    step(dt);
    if (t > nextFlash) { flash = 1; flashAt = [0.15 + Math.random() * 0.7, 0.6 + Math.random() * 0.35]; nextFlash = t + 6 + Math.random() * 10; }
    if (bolt > 0) { bolt = Math.max(0, bolt - dt * 1.7); if ((boltRedraw -= dt) <= 0 && bolt > 0.25) { drawBolts(); boltRedraw = 0.07; } }   // flicker, then fade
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
