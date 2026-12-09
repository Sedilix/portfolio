// Liquid glass against a storm: iridescent glass forms that drift, merge and part, and follow the cursor,
// over dark storm clouds. One WebGL2 fragment shader, no library. Any <canvas data-liquid> on the page gets one;
// with data-text, that line is painted into the clouds so the glass bends it.
// Each canvas renders only while on screen; reduced motion draws one still frame; no WebGL2 leaves the CSS backdrop.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime, uFlash, uHasText;
uniform vec3 uTrail[6];            // cursor trail: x, y (0..1, y down), strength
uniform sampler2D uText;
out vec4 o;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return v; }

// the storm: layered clouds, darker above, lit from within by the occasional flash
vec3 storm(vec2 uv) {
  vec2 p = uv * vec2(uRes.x / uRes.y, 1.) * 2.2;
  float t = uTime * .025;
  float c = fbm(p + vec2(t, -t * .4) + fbm(p * .6 - t) * 1.4);
  float c2 = fbm(p * 2.4 - vec2(t * 1.6, 0.));
  float shape = smoothstep(.28, .85, c * .75 + c2 * .35);
  vec3 col = mix(vec3(.035, .04, .05), vec3(.36, .37, .4), shape);
  col = mix(col, vec3(.72, .73, .76), smoothstep(.62, .95, c2 * shape));
  col *= .55 + .55 * (1. - uv.y * .55);
  col += uFlash * vec3(.55, .6, .75) * shape * smoothstep(.9, .1, length(uv - vec2(.7, .25)));
  if (uHasText > .5) col = mix(col, vec3(.93), texture(uText, uv).a);
  return col;
}

// the glass: a field of drifting forms (round blobs and stretched ones), plus the cursor's trail
// a rounded, bounded profile (no spike at the centre, so the glass is a smooth dome)
float form(vec2 p, vec2 c, float r) { vec2 d = p - c; return r * r / (dot(d, d) + r * r * .35); }
float tube(vec2 p, vec2 a, vec2 b, float r) {
  vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
  vec2 d = pa - ba * h; return r * r / (dot(d, d) + r * r * .35);
}
float field(vec2 p) {
  float t = uTime * .22, f = 0.;
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    vec2 c = vec2(.5 + .42 * sin(t * (.7 + k * .13) + k * 2.1), .5 + .32 * cos(t * (.55 + k * .11) + k * 1.3));
    c.x *= uRes.x / uRes.y;
    f += form(p, c, .07 + .025 * sin(k * 3.7 + t));
  }
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    vec2 a = vec2(.25 + .5 * k + .15 * sin(t * .8 + k), .3 + .2 * cos(t * .6 + k * 2.));
    vec2 b = a + .32 * vec2(cos(t * .5 + k * 3.), sin(t * .45 + k * 1.7));
    a.x *= uRes.x / uRes.y; b.x *= uRes.x / uRes.y;
    f += tube(p, a, b, .045);
  }
  for (int i = 0; i < 6; i++) {
    vec3 m = uTrail[i];
    f += form(p, vec2(m.x * uRes.x / uRes.y, m.y), .085 * m.z * (1. - float(i) * .12));
  }
  return f;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1. - gl_FragCoord.y / uRes.y);
  vec2 p = vec2(uv.x * uRes.x / uRes.y, uv.y);
  float f = field(p);
  vec3 col = storm(uv);
  float inside = smoothstep(.96, 1.04, f);
  if (inside > 0.) {
    float e = 1.5 / uRes.y;
    vec2 g = vec2(field(p + vec2(e, 0.)) - f, field(p + vec2(0., e)) - f) / e;
    float thick = smoothstep(1., 2.6, f);
    vec3 n = normalize(vec3(-g * .028, 1.));
    vec2 off = n.xy * (.05 + .07 * thick);
    vec3 refr = vec3(storm(uv - off * 1.12).r, storm(uv - off).g, storm(uv - off * .88).b);   // dispersion
    float rim = 1. - smoothstep(1., 1.4, f);                                                // the thin edge
    float fres = pow(1. - n.z, 1.6);
    vec3 film = .5 + .5 * cos(6.2832 * (fres * 1.4 + rim * .8 + uTime * .05 + vec3(0., .33, .67)));  // thin-film colours
    float spec = pow(max(dot(n, normalize(vec3(-.4, .55, .75))), 0.), 70.) + .6 * pow(max(dot(n, normalize(vec3(.5, -.3, .8))), 0.), 140.);
    vec3 glass = refr * (.92 + .1 * thick) + film * (rim * .55 + fres * .35) + vec3(spec * 1.4) + vec3(.03, .04, .06);
    col = mix(col, glass, inside);
  }
  col *= 1. - .35 * pow(length(uv - .5) * 1.25, 2.);   // vignette
  o = vec4(col, 1.);
}`;

function start(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);

  // the headline, painted into a texture so the glass can bend it
  const text = canvas.dataset.text;
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(U('uText'), 0);
  const paintText = () => {
    if (!text) return gl.uniform1f(U('uHasText'), 0);
    const c = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
    const x = c.getContext('2d'), s = c.height / 100;
    x.fillStyle = '#fff';
    x.font = `400 ${Math.round(Math.min(12 * s, c.width / 11))}px Anton, Impact, sans-serif`;
    const lines = text.split('|'), lh = Math.min(12 * s, c.width / 11) * 1.05;
    lines.forEach((l, i) => x.fillText(l.trim().toUpperCase(), c.width * 0.06, c.height * 0.86 - (lines.length - 1 - i) * lh));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.uniform1f(U('uHasText'), 1);
  };

  const trail = Array.from({ length: 6 }, () => [-2, -2, 0]);
  let mouse = [-2, -2], energy = 0, raf = 0, flash = 0, nextFlash = 3;
  canvas.parentElement.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const m = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    energy = Math.min(1.4, energy + Math.hypot(m[0] - mouse[0], m[1] - mouse[1]) * 6 + 0.05);
    mouse = m;
  }, { passive: true });

  const size = () => {
    const dpr = Math.min(devicePixelRatio, 1) * (innerWidth < 720 ? 0.8 : 0.9);
    canvas.width = Math.max(2, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(2, Math.round(canvas.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U('uRes'), canvas.width, canvas.height);
    paintText();
  };
  const draw = (now) => {
    const t = now / 1000;
    for (let i = trail.length - 1; i > 0; i--) trail[i] = trail[i - 1].map((v, k) => trail[i][k] + (v - trail[i][k]) * 0.35);
    trail[0] = [mouse[0], mouse[1], energy];
    energy *= 0.96;
    if (t > nextFlash) { flash = 1; nextFlash = t + 5 + Math.random() * 9; }        // a distant flash every so often
    flash *= 0.9;
    gl.uniform1f(U('uTime'), t);
    gl.uniform1f(U('uFlash'), flash * (0.6 + 0.4 * Math.sin(t * 40)));
    gl.uniform3fv(U('uTrail'), trail.flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now) => { raf = requestAnimationFrame(loop); draw(now); };

  new ResizeObserver(() => { size(); if (still) draw(8000); }).observe(canvas);
  size();
  canvas.closest('[data-liquid-host]')?.classList.add('liquid-live');
  if (still) return draw(8000);
  new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); raf = 0; if (e.isIntersecting) raf = requestAnimationFrame(loop); }).observe(canvas);
}

document.fonts.ready.then(() => document.querySelectorAll('canvas[data-liquid]').forEach((c) => { try { start(c); } catch (e) { console.warn('liquid:', e); } }));
