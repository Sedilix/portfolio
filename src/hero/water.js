// Liquid-glass water, in one small WebGL2 shader (no library).
// It redraws the hero art (the painted street inside the torn paper, then the ink Merlion) so that
//  - the bay behind the Merlion ripples and bends its reflections, with glints and a rainbow fringe;
//  - the water arc from the Merlion's mouth is a thick refractive stream that bends what is behind it,
//    flows, wobbles and breaks up as it falls. Moving the pointer stirs the water.
// Reduced motion, no WebGL2 or any failure: the still images stay as they are.
const hero = document.querySelector('.hero');
const canvas = hero?.querySelector('canvas.water');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERT = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uScene, uMerlion, uStrip;
uniform vec2 uRes, uMouse;
uniform float uTime, uStir;
uniform vec2 uJet[33];
out vec4 o;
const float HORIZON = 372.;   // where the bay starts in the painted street (art units)

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec4 sceneAt(vec2 p) { return texture(uScene, vec2(p.x / 800., (p.y + 160.) / 1040.)); }
vec4 merAt(vec2 p) { return texture(uMerlion, vec2(p.x / 800., (p.y + 40.) / 1040.)); }
float stripAt(vec2 p) { return texture(uStrip, p / vec2(800., 1000.)).a; }

float waves(vec2 p) {
  float t = uTime;
  float h = sin(p.x * .09 + t * 1.3 + sin(p.y * .05) * 2.) * .5 + sin(p.x * .035 - p.y * .06 - t * .9) * .6
          + noise(p * vec2(.05, .12) + vec2(t * .4, 0.)) * 1.2;
  float d = length(p - uMouse);
  return h + uStir * sin(d * .25 - t * 8.) * exp(-d * .02) * 2.;
}

// everything behind the stream, premultiplied: the street (rippling below the horizon), the Merlion's shadow, the Merlion
vec4 world(vec2 p) {
  vec4 c = vec4(0.);
  float m = stripAt(p);
  if (m > .001) {
    vec3 col;
    if (p.y > HORIZON) {
      float depth = clamp((p.y - HORIZON) / 400., 0., 1.), h = waves(p);
      vec2 g = vec2(waves(p + vec2(.8, 0.)) - h, waves(p + vec2(0., .8)) - h) / .8;
      vec2 off = g * (2.5 + 7. * depth);
      col = vec3(sceneAt(p + off * 1.07).r, sceneAt(p + off).g, sceneAt(p + off * .93).b);
      vec3 n = normalize(vec3(-g * 2.2, 1.));
      col += pow(max(dot(n, normalize(vec3(.35, -.5, .8))), 0.), 60.) * .9 + pow(1. - n.z, 2.) * .25 * vec3(.85, .95, 1.);
    } else col = sceneAt(p).rgb;
    c = vec4(col * m, m);
  }
  float sh = 0.;
  for (int i = 0; i < 5; i++) sh += merAt(p - vec2(float(i) - 2., 12. + float(i) * 2.)).a;
  sh *= .09;
  c = vec4(c.rgb * (1. - sh), max(c.a, sh));
  vec4 me = merAt(p);
  return vec4(me.rgb * me.a + c.rgb * (1. - me.a), me.a + c.a * (1. - me.a));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / uRes.x * 800., (1. - gl_FragCoord.y / uRes.y) * 1000.);
  vec4 c = world(p);

  // the stream: nearest point on the arc, how far across it we are, which side
  float best = 1e9, t = 0., side = 1.; vec2 nrm = vec2(0.);
  for (int i = 0; i < 32; i++) {
    vec2 a = uJet[i], ab = uJet[i + 1] - a;
    float s = clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.);
    vec2 dv = p - a - ab * s;
    float d = length(dv);
    if (d < best) { best = d; t = (float(i) + s) / 32.; vec2 n = normalize(vec2(-ab.y, ab.x)); nrm = n; side = sign(dot(dv, n)); }
  }
  float w = (9. + 16. * t) * (1. + .18 * sin(t * 40. - uTime * 9.) + .12 * noise(vec2(t * 30. - uTime * 5., 3.)))
          * (1. + uStir * .4 * exp(-length(p - uMouse) * .03));
  float u = best / w;
  if (u < 1.05) {
    float cover = smoothstep(1.02, .9, u);
    float breakup = t > .72 ? smoothstep(.35, .55, noise(vec2(t * 46. - uTime * 7., side))) : 1.;
    float fade = smoothstep(1., .7, t) * breakup;
    float h = sqrt(max(1. - u * u, 0.));
    vec2 off = nrm * side * (1. - h) * (12. + 14. * t);
    vec4 r = world(p - off * 1.1), g = world(p - off), b = world(p - off * .9);
    vec3 refr = vec3(r.r, g.g, b.b);
    float flow = noise(vec2(t * 26. - uTime * 6., side * 2.));
    float rim = pow(u, 3.);
    float hl = smoothstep(.3, .5, u) * smoothstep(.8, .55, u) * (.5 + .8 * flow) * (side > 0. ? 1. : .45);
    float core = smoothstep(.22, 0., abs(u - .12)) * .35 * flow;
    vec3 rainbow = .5 + .5 * cos(6.2832 * (u * 1.6 + t * 3. - uTime * .3 + vec3(0., .33, .67)));
    // over the dark room the stream is pale, lit glass; over the painting it is mostly what it bends
    vec3 behind = g.a > .001 ? refr / max(g.a, .001) : vec3(0.);
    vec3 glass = mix(vec3(.62, .7, .8), behind * .92 + vec3(.04, .07, .1), g.a)
               + vec3(1.) * (rim * .7 + hl * 1.2 + core) + rainbow * smoothstep(.7, 1., u) * .5;
    float a = clamp(mix(.1 + .08 * h, 1., g.a) + rim * .9 + hl * .9 + core, 0., 1.);  // on the dark: clear glass, bright edges
    c = mix(c, vec4(glass * a, a), cover * fade);
  }
  o = vec4(c.rgb / max(c.a, 1e-4), c.a);   // the canvas takes straight alpha
}`;

const load = (src) => new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = src; });

async function start() {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false });
  if (!gl) return;
  const art = hero.querySelector('svg.art');
  const [scene, merlion] = await Promise.all([...art.querySelectorAll('image.painted')].map((i) => load(i.getAttribute('href'))));

  // the torn strip, rasterised from the same path the SVG clips with
  const strip = Object.assign(document.createElement('canvas'), { width: 400, height: 500 });
  const sc = strip.getContext('2d');
  sc.scale(0.5, 0.5);
  sc.fill(new Path2D(art.querySelector('#strip path').getAttribute('d')));

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  [scene, merlion, strip].forEach((img, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  });
  const U = (n) => gl.getUniformLocation(prog, n);
  gl.uniform1i(U('uScene'), 0); gl.uniform1i(U('uMerlion'), 1); gl.uniform1i(U('uStrip'), 2);

  // the arc from the mouth, in art units (the same curve the still fallback draws)
  const c = [[325, 450], [175, 402], [95, 509], [35, 980]];
  const jet = new Float32Array(66);
  for (let i = 0; i <= 32; i++) {
    const t = i / 32, k = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    jet[i * 2] = k.reduce((s, w, j) => s + w * c[j][0], 0);
    jet[i * 2 + 1] = k.reduce((s, w, j) => s + w * c[j][1], 0);
  }
  gl.uniform2fv(U('uJet'), jet);

  let mouse = [-999, -999], stir = 0, raf = 0, t0 = performance.now();
  addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse = [(e.clientX - r.left) / r.width * 800, (e.clientY - r.top) / r.height * 1000];
    stir = Math.min(1, stir + 0.08);
  }, { passive: true });

  const size = () => {
    const dpr = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U('uRes'), canvas.width, canvas.height);
  };
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    stir *= 0.97;
    gl.uniform1f(U('uTime'), (now - t0) / 1000);
    gl.uniform2f(U('uMouse'), mouse[0], mouse[1]);
    gl.uniform1f(U('uStir'), stir);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  new ResizeObserver(size).observe(canvas);
  size();
  frame(performance.now());
  hero.classList.add('gl');
  new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) raf = requestAnimationFrame(frame); }).observe(hero);
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); hero.classList.remove('gl'); });
}

// started last, once every helper above exists
if (canvas && !still) start().catch((e) => { console.warn('water:', e); hero.classList.remove('gl'); });
