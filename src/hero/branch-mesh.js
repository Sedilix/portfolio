// Procedural 3D bougainvillea branch & sculpted 5-petal blossom mesh for WebGL2.
// Zero dependencies, deterministic geometry, true 3D normals, wind sway + pointer bend.

export const BRANCH_VERT = `#version 300 es
precision highp float;

in vec3 aPos;
in vec3 aNormal;
in vec2 aMeta; // (swayWeight 0..1, matId: 0=bark, 1=petal, 2=stamen)

uniform vec2 uCam;
uniform vec2 uPointer; // normalized 0..1
uniform float uAspect;
uniform float uTime;
uniform float uMotion;
uniform float uAudio;

out vec3 vNormal;
out vec3 vWorldPos;
out float vMat;
out float vSway;

void main() {
  float t = uTime * uMotion;
  float w = aMeta.x;
  vec3 pos = aPos;

  // Organic 3D wind sway (anchored at right edge where w = 0, free at twig tips where w = 1)
  float windX = sin(t * 1.1 + pos.y * 4.5 + pos.z * 2.4) * 0.014 * w;
  float windY = cos(t * 1.35 + pos.x * 5.2) * 0.018 * w * (1.0 + uAudio * 0.45);
  float windZ = sin(t * 0.85 + pos.x * 3.8) * 0.020 * w;
  pos += vec3(windX, windY, windZ);

  // Interactive 3D cursor brush: twigs gently bend away from pointer in 3D space
  vec2 ptrNDC = vec2(uPointer.x * 2.0 - 1.0, -(uPointer.y * 2.0 - 1.0));
  vec2 estNDC = vec2(pos.x / (max(pos.z, 0.4) * max(uAspect, 0.6)) * 1.55, -pos.y / max(pos.z, 0.4) * 1.55);
  vec2 toBranch = estNDC - ptrNDC;
  float dist = length(toBranch);
  float push = exp(-dist * dist * 10.5) * w * uMotion;
  vec2 pushDir = normalize(toBranch + 1e-4);
  pos.x += pushDir.x * push * 0.06;
  pos.y -= pushDir.y * push * 0.06;
  pos.z += push * 0.035;

  // True 3D perspective camera orbit around right-edge anchor
  vec3 camPos = pos + vec3(-uCam.x * 0.12 * (1.35 - pos.z * 0.45), -uCam.y * 0.09 * (1.35 - pos.z * 0.45), 0.0);
  float yaw = uCam.x * 0.14;
  float cy = cos(yaw), sy = sin(yaw);
  vec3 pivot = vec3(0.92, -0.05, 0.82);
  vec3 rel = camPos - pivot;
  vec3 rot = vec3(rel.x * cy - rel.z * sy, rel.y, rel.x * sy + rel.z * cy) + pivot;

  vec3 nrm = normalize(vec3(aNormal.x * cy - aNormal.z * sy, aNormal.y, aNormal.x * sy + aNormal.z * cy));

  float fov = 1.55;
  float zSafe = max(rot.z, 0.25);
  vec2 ndc = vec2((rot.x / zSafe) * (fov / max(uAspect, 0.6)), -(rot.y / zSafe) * fov);
  float ndcZ = clamp((zSafe - 0.25) / 2.2, 0.0, 1.0) * 2.0 - 1.0;

  gl_Position = vec4(ndc, ndcZ, 1.0);
  vNormal = nrm;
  vWorldPos = rot;
  vMat = aMeta.y;
  vSway = w;
}`;

export const BRANCH_FRAG = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in float vMat;
in float vSway;

uniform float uAudio;

out vec4 outColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(vec3(0.0, 0.0, 1.0));
  vec3 Lkey = normalize(vec3(-0.62, -0.52, 0.68));
  vec3 Lfill = normalize(vec3(0.65, 0.35, 0.55));

  float ndl = max(dot(N, Lkey), 0.0);
  float fill = max(dot(N, Lfill), 0.0);
  float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);
  float inkEdge = smoothstep(0.14, 0.42, abs(dot(N, V)));

  vec3 col;
  if (vMat < 0.5) {
    // Sculpted dark charcoal-bronze bark with antique-gold rim gleam
    vec3 barkDark = vec3(0.08, 0.068, 0.062);
    vec3 barkMid = vec3(0.24, 0.19, 0.15);
    vec3 goldRim = vec3(0.84, 0.67, 0.38);
    col = mix(barkDark, barkMid, ndl * 0.78 + fill * 0.25);
    col += goldRim * fresnel * (0.45 + ndl * 0.4 + uAudio * 0.2);
    col *= mix(0.4, 1.0, inkEdge);
  } else if (vMat < 1.5) {
    // Organic sculpted crimson-vermilion petals with soft gongbi shading & warm rim
    vec3 crimsonDeep = vec3(0.32, 0.06, 0.09);
    vec3 crimsonMid = vec3(0.74, 0.18, 0.20);
    vec3 crimsonGlow = vec3(0.94, 0.42, 0.34);
    col = mix(crimsonDeep, crimsonMid, 0.28 + ndl * 0.72);
    col += crimsonGlow * pow(ndl, 2.2) * (0.34 + uAudio * 0.28);
    col += vec3(0.96, 0.76, 0.54) * fresnel * 0.26;
    col *= mix(0.52, 1.0, inkEdge);
  } else {
    // Warm glowing antique-gold stamen core
    col = vec3(0.96, 0.80, 0.46) * (0.85 + ndl * 0.35 + uAudio * 0.3);
  }

  outColor = vec4(col, 1.0);
}`;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function cubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [
    k0 * p0[0] + k1 * p1[0] + k2 * p2[0] + k3 * p3[0],
    k0 * p0[1] + k1 * p1[1] + k2 * p2[1] + k3 * p3[1],
    k0 * p0[2] + k1 * p1[2] + k2 * p2[2] + k3 * p3[2],
  ];
}

export function buildBranchGeometry() {
  const verts = []; // 8 floats: px, py, pz, nx, ny, nz, weight, matId
  const indices = [];
  let vOff = 0;

  const pushVert = (p, n, w, mat) => {
    verts.push(p[0], p[1], p[2], n[0], n[1], n[2], w, mat);
    return vOff++;
  };

  function addTube(p0, p1, p2, p3, rStart, rEnd, wStart, wEnd, segs = 16, sides = 8) {
    const rings = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = cubicBezier(p0, p1, p2, p3, t);
      const cNext = cubicBezier(p0, p1, p2, p3, Math.min(1, t + 0.02));
      const cPrev = cubicBezier(p0, p1, p2, p3, Math.max(0, t - 0.02));
      const tan = norm(sub(cNext, cPrev));
      const upRef = Math.abs(tan[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
      const right = norm(cross(tan, upRef));
      const up = norm(cross(right, tan));
      const r = rStart + (rEnd - rStart) * t;
      const w = wStart + (wEnd - wStart) * t;

      const ring = [];
      for (let j = 0; j < sides; j++) {
        const ang = (j / sides) * Math.PI * 2;
        const n = norm(add(scale(right, Math.cos(ang)), scale(up, Math.sin(ang))));
        ring.push(pushVert(add(c, scale(n, r)), n, w, 0));
      }
      rings.push(ring);
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < sides; j++) {
        const jn = (j + 1) % sides;
        const a = rings[i][j], b = rings[i][jn], c = rings[i + 1][jn], d = rings[i + 1][j];
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  // Sculpt a lush, smooth-rounded 3D 5-petal cupped blossom (curved fan petals, zero pointy polygons)
  function addBlossom(center, dir, radius, weight, rotSeed) {
    const fwd = norm(dir);
    const upRef = Math.abs(fwd[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const right = norm(cross(fwd, upRef));
    const up = norm(cross(right, fwd));

    const STEPS = 8; // smooth curved petal contour
    for (let k = 0; k < 5; k++) {
      const ang = rotSeed + (k / 5) * Math.PI * 2;
      const pDir = norm(add(scale(right, Math.cos(ang)), scale(up, Math.sin(ang))));
      const pSide = norm(cross(fwd, pDir));

      // Center of this rounded petal sits slightly out from the flower core
      const pCenter = add(add(center, scale(pDir, radius * 0.56)), scale(fwd, radius * 0.16));
      const cNrm = norm(add(scale(fwd, 0.85), scale(pDir, 0.25)));
      const cIdx = pushVert(pCenter, cNrm, weight, 1);

      const rimIdx = [];
      for (let s = 0; s < STEPS; s++) {
        const theta = (s / STEPS) * Math.PI * 2;
        const along = Math.cos(theta) * radius * 0.52;
        const across = Math.sin(theta) * radius * 0.42;
        const cup = (0.5 + 0.5 * Math.cos(theta)) * radius * 0.18;
        const pt = add(add(pCenter, scale(pDir, along)), add(scale(pSide, across), scale(fwd, cup)));
        const pn = norm(add(add(cNrm, scale(pDir, Math.cos(theta) * 0.28)), scale(pSide, Math.sin(theta) * 0.28)));
        rimIdx.push(pushVert(pt, pn, weight, 1));
      }
      for (let s = 0; s < STEPS; s++) {
        indices.push(cIdx, rimIdx[s], rimIdx[(s + 1) % STEPS]);
      }
    }

    // Smooth 6-sided golden stamen dome
    const sr = radius * 0.2;
    const sTop = pushVert(add(center, scale(fwd, radius * 0.28)), fwd, weight, 2);
    const sRing = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const d = add(scale(right, Math.cos(a) * sr), scale(up, Math.sin(a) * sr));
      sRing.push(pushVert(add(center, d), norm(add(fwd, d)), weight, 2));
    }
    for (let k = 0; k < 6; k++) {
      indices.push(sTop, sRing[k], sRing[(k + 1) % 6]);
    }
  }

  // Framed cleanly in the right foreground obsidian/tear zone (works across 16:9 and narrow panes)
  const main = [[1.04, -0.14, 0.84], [0.86, -0.06, 0.74], [0.70, 0.06, 0.65], [0.54, 0.16, 0.60]];
  addTube(main[0], main[1], main[2], main[3], 0.011, 0.0032, 0.0, 0.92, 18, 8);

  const twigs = [
    // Upper-left delicate shoot curving up toward the Supertree
    { pts: [cubicBezier(...main, 0.42), [0.74, -0.12, 0.68], [0.64, -0.11, 0.62], [0.55, -0.05, 0.58]], r0: 0.0062, r1: 0.0018, w0: 0.4, w1: 1.0 },
    // Lower trailing branch into the obsidian dark corner
    { pts: [cubicBezier(...main, 0.30), [0.84, 0.06, 0.72], [0.79, 0.20, 0.66], [0.70, 0.31, 0.62]], r0: 0.0058, r1: 0.0018, w0: 0.3, w1: 0.95 },
    // Mid-left graceful twig
    { pts: [cubicBezier(...main, 0.68), [0.60, 0.10, 0.62], [0.52, 0.08, 0.58], [0.46, 0.12, 0.55]], r0: 0.0048, r1: 0.0016, w0: 0.66, w1: 1.0 },
    // Upper-right small fork
    { pts: [cubicBezier(...main, 0.20), [0.90, -0.18, 0.78], [0.83, -0.22, 0.73], [0.76, -0.22, 0.69]], r0: 0.0052, r1: 0.0016, w0: 0.2, w1: 0.78 },
  ];

  twigs.forEach((tw) => addTube(tw.pts[0], tw.pts[1], tw.pts[2], tw.pts[3], tw.r0, tw.r1, tw.w0, tw.w1, 12, 6));

  // Organic clustered crimson blossoms along the 3D bough & twig tips (facing camera + key light)
  const blossoms = [
    { c: cubicBezier(...main, 0.96), d: [-0.25, -0.18, 0.92], r: 0.019, w: 0.92, s: 0.3 },
    { c: add(cubicBezier(...main, 0.88), [0.014, -0.015, -0.008]), d: [0.15, -0.2, 0.92], r: 0.015, w: 0.86, s: 1.5 },
    { c: cubicBezier(...main, 0.56), d: [-0.15, -0.25, 0.92], r: 0.018, w: 0.56, s: 2.2 },
    { c: add(cubicBezier(...main, 0.52), [-0.014, 0.014, -0.01]), d: [0.22, -0.1, 0.92], r: 0.014, w: 0.52, s: 0.9 },
    { c: cubicBezier(...main, 0.28), d: [0.18, -0.18, 0.92], r: 0.016, w: 0.28, s: 3.0 },
  ];

  twigs.forEach((tw, idx) => {
    const tip = tw.pts[3];
    const near = cubicBezier(...tw.pts, 0.82);
    const mid = cubicBezier(...tw.pts, 0.58);
    blossoms.push(
      { c: tip, d: [-0.22, -0.15, 0.92], r: 0.018, w: tw.w1, s: idx * 1.2 },
      { c: add(near, [0.013, -0.013, -0.008]), d: [0.18, -0.2, 0.92], r: 0.015, w: tw.w0 + (tw.w1 - tw.w0) * 0.82, s: idx * 1.9 + 0.6 },
      { c: add(mid, [-0.012, 0.012, -0.008]), d: [-0.12, -0.26, 0.92], r: 0.013, w: tw.w0 + (tw.w1 - tw.w0) * 0.58, s: idx * 2.5 + 1.1 },
    );
  });

  blossoms.forEach((b) => addBlossom(b.c, b.d, b.r, b.w, b.s));

  return {
    vertices: new Float32Array(verts),
    indices: new Uint16Array(indices),
    count: indices.length,
  };
}
