// Real-time lightning, simulated the way a negative cloud-to-ground flash forms, and its thunder.
//
// 1. Stepped leader: a faint channel leaves the cloud base and gropes downward in short bursts (~50 m steps with
//    pauses), branching as it goes. It grows where the electric potential is highest: the dielectric breakdown
//    model, with the Laplace solve approximated by summed point charges (Kim & Lin's fast Laplacian growth). The
//    channel is held at low potential, the strike point attracts, and the cloud-to-ground field pulls it down.
// 2. Return stroke: when a branch touches the strike point, current races back up that one connected path. That is
//    the flash you see (over 99% of the light). Big branches glow briefly with it; small ones barely.
// 3. Dart leaders: 1-3 more strokes re-use the main channel only, 40-80 ms apart, each weaker: the flicker.
// 4. Colour: the channel is ~30,000 K, so a white-hot core; ionised nitrogen gives the blue-violet halo; the faint
//    leader is violet; the channel cools through a brief warm afterglow.
// Every bolt is grown fresh, so no two are alike. Drawn at full device resolution.

const CELL = 7;                                                            // simulation grid, CSS px
const ETA = 5.5;                                                           // higher: straighter, fewer branches

export function lightning() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const strikes = [];
  let cssW = 1, cssH = 1, scale = 1;

  const resize = (w, h, deviceW) => { cssW = w; cssH = h; scale = deviceW / w; canvas.width = deviceW; canvas.height = Math.round(h * scale); };

  // ---- the leader: dielectric breakdown growth on a grid ----
  const strike = (u, v) => {                                               // u, v: strike point, 0..1, v up
    const gw = Math.ceil(cssW / CELL), gh = Math.ceil(cssH / CELL);
    const target = [u * gw, (1 - v) * gh];
    const s = {
      gw, gh, target, x: [], y: [], parent: [], px: [], py: [], kinks: [], cand: new Map(), taken: new Set(),
      phase: 'leader', t: 0, hit: -1, main: null, strokes: null, done: false,
    };
    const start = Math.max(1, Math.min(gw - 2, Math.round(target[0] + (Math.random() - 0.5) * gw * 0.45)));
    add(s, start, 0, -1);
    strikes.push(s);
    return s;
  };

  const add = (s, x, y, p) => {
    const i = s.x.length, k = y * 8192 + x;
    s.x.push(x); s.y.push(y); s.parent.push(p); s.taken.add(k); s.cand.delete(k);
    // where it is drawn: jittered inside its cell, with fractal kinks from its parent, so no grid shows
    const jx = (x + 0.5 + (Math.random() - 0.5) * 0.9) * CELL, jy = (y + 0.5 + (Math.random() - 0.5) * 0.9) * CELL;
    s.px.push(jx); s.py.push(jy); s.kinks.push(p >= 0 ? kinks(s.px[p], s.py[p], jx, jy) : []);
    // the new channel cell lowers the potential around it: update every candidate, then add its free neighbours
    for (const c of s.cand.values()) c.phi += 1 - 0.5 / Math.hypot(c.x - x, c.y - y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, nk = ny * 8192 + nx;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= s.gw || ny > s.gh || s.taken.has(nk) || s.cand.has(nk)) continue;
      let phi = 0;
      for (let j = 0; j <= i; j++) phi += 1 - 0.5 / Math.hypot(s.x[j] - nx, s.y[j] - ny);
      s.cand.set(nk, { x: nx, y: ny, phi, p: i });
    }
    return i;
  };

  // midpoint displacement, two levels deep: the channel stays jagged at every scale, like a real one
  const kinks = (ax, ay, bx, by) => {
    const mid = (x1, y1, x2, y2, k) => { const o = (Math.random() - 0.5) * k; return [(x1 + x2) / 2 - (y2 - y1) * o, (y1 + y2) / 2 + (x2 - x1) * o]; };
    const [mx, my] = mid(ax, ay, bx, by, 0.55), [qx, qy] = mid(ax, ay, mx, my, 0.5), [rx, ry] = mid(mx, my, bx, by, 0.5);
    return [qx, qy, mx, my, rx, ry];
  };

  const grow = (s, n) => {
    const [tx, ty] = s.target, reach = Math.hypot(s.gw, s.gh);
    for (let step = 0; step < n && s.phase === 'leader'; step++) {
      // growth chance: the channel's own field (tips stick out), the cloud-to-ground field (down), and the strike
      // point's pull, combined, normalised over all candidates, then raised to ETA, so the leading tips win but
      // side branches still break out
      let lo = Infinity, hi = -Infinity;
      for (const c of s.cand.values()) { if (c.phi < lo) lo = c.phi; if (c.phi > hi) hi = c.phi; }
      const span = hi - lo || 1, list = [], score = [];
      let smin = Infinity, smax = -Infinity;
      for (const c of s.cand.values()) {
        const d = Math.hypot(c.x - tx, c.y - ty);
        const v = 0.5 * (c.phi - lo) / span + 0.25 * (c.y / s.gh) + (1 - d / reach) + 0.6 / (1 + d / 2);
        list.push(c); score.push(v); if (v < smin) smin = v; if (v > smax) smax = v;
      }
      const sspan = smax - smin || 1, weights = score.map((v) => ((v - smin) / sspan) ** ETA);
      const total = weights.reduce((a, b) => a + b, 0);
      let r = Math.random() * total, pick = list[list.length - 1];
      for (let j = 0; j < list.length; j++) if ((r -= weights[j]) <= 0) { pick = list[j]; break; }
      const i = add(s, pick.x, pick.y, pick.p);
      if (Math.hypot(pick.x - tx, pick.y - ty) <= 1.6 || s.x.length > 3000) connect(s, i);
    }
  };

  // ---- the return stroke and the dart leaders ----
  const connect = (s, tip) => {
    // the last step lands exactly on the strike point
    const i = s.x.length;
    s.x.push(s.target[0]); s.y.push(s.target[1]); s.parent.push(tip);
    s.px.push(s.target[0] * CELL); s.py.push(s.target[1] * CELL);
    s.kinks.push(kinks(s.px[tip], s.py[tip], s.px[i], s.py[i]));
    s.hit = i; s.phase = 'stroke'; s.t = 0;
    s.main = new Set();
    for (let j = i; j >= 0; j = s.parent[j]) s.main.add(j);
    // how much of the tree hangs below each cell: big branches carry more charge and glow more
    const below = new Float32Array(s.x.length).fill(1);
    for (let j = s.x.length - 1; j > 0; j--) below[s.parent[j]] += below[j];
    s.below = below;
    let t = 0;
    s.strokes = [{ t: 0, a: 1 }];
    for (let k = 0, n = 1 + Math.floor(Math.random() * 3); k < n; k++) { t += 0.04 + Math.random() * 0.045; s.strokes.push({ t, a: 0.75 - k * 0.18 }); }
    s.onStroke?.(s);
  };

  const light = (s) => {                                                   // main-channel brightness now
    let a = 0;
    for (const k of s.strokes) if (s.t >= k.t) a += k.a * Math.exp(-(s.t - k.t) / 0.045);
    return a;
  };

  // ---- drawing ----
  const pathOf = (s, keep) => {
    const p = new Path2D();
    for (let j = 1; j < s.x.length; j++) {
      if (!keep(j)) continue;
      const q = s.parent[j];
      const k = s.kinks[j];
      p.moveTo(s.px[q] * scale, s.py[q] * scale);
      for (let m = 0; m < 6; m += 2) p.lineTo(k[m] * scale, k[m + 1] * scale);
      p.lineTo(s.px[j] * scale, s.py[j] * scale);
    }
    return p;
  };
  const stroke = (p, layers) => {
    for (const [width, color] of layers) { ctx.lineWidth = width * scale; ctx.strokeStyle = color; ctx.stroke(p); }
  };

  const draw = (dt) => {
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = ctx.lineJoin = 'round';
    let flash = 0, flashAt = null;
    for (const s of strikes) {
      s.t += dt;
      if (s.phase === 'leader') {
        // the leader advances in bursts with pauses, faint and violet
        if (Math.random() < 0.75) grow(s, 18 + Math.floor(Math.random() * 34));
        if (s.phase === 'leader') {
          const tipFrom = Math.max(1, s.x.length - 40);
          stroke(pathOf(s, () => true), [[5, 'rgba(120,110,255,0.10)'], [1.3, 'rgba(190,185,255,0.55)']]);
          stroke(pathOf(s, (j) => j >= tipFrom), [[2, 'rgba(220,220,255,0.6)']]);
          flash = Math.max(flash, 0.08 + Math.random() * 0.08);
          flashAt = [s.px[0] / cssW, 1];
          continue;
        }
      }
      // return stroke, dart leaders, afterglow
      const a = light(s), glow = Math.exp(-s.t / 0.28);
      if (a + glow < 0.02) { s.done = true; continue; }
      const branchA = Math.exp(-s.t / 0.06), maxBelow = s.below[0];
      if (!s.paths) {
        s.paths = { main: pathOf(s, (j) => s.main.has(j)), branches: [0.5, 0.2, 0.06, 0].map((lo, b, all) => pathOf(s, (j) => {
          if (s.main.has(j)) return false;
          const f = Math.sqrt(s.below[j] / maxBelow);
          return f >= lo && (b === 0 || f < all[b - 1]);
        })) };
      }
      [0.85, 0.45, 0.2, 0.08].forEach((f, b) => {
        const k = branchA * f;
        if (k > 0.01) stroke(s.paths.branches[b], [[9, `rgba(140,130,255,${0.1 * k})`], [2.4, `rgba(190,200,255,${0.5 * k})`], [0.9, `rgba(255,255,255,${0.9 * k})`]]);
      });
      const warm = Math.min(1, s.t / 0.35);                               // cooling: white-hot to a faint warm glow
      const core = `rgba(255,${Math.round(255 - 40 * warm)},${Math.round(255 - 75 * warm)},${Math.min(1, a + glow * 0.35)})`;
      stroke(s.paths.main, [
        [46, `rgba(120,110,255,${0.05 * a})`],
        [16, `rgba(150,160,255,${0.16 * a + 0.03 * glow})`],
        [5.5, `rgba(200,210,255,${0.55 * a + 0.08 * glow})`],
        [2.2, core],
      ]);
      // where it lands: a flare
      const hx = s.px[s.hit] * scale, hy = s.py[s.hit] * scale, R = 70 * scale * (0.5 + a);
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, R);
      g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a)})`); g.addColorStop(0.15, `rgba(190,200,255,${0.45 * a})`); g.addColorStop(1, 'rgba(120,110,255,0)');
      ctx.fillStyle = g; ctx.fillRect(hx - R, hy - R, R * 2, R * 2);
      if (a > flash) { flash = a; flashAt = [s.px[0] / cssW, 1 - s.py[0] / cssH]; }
    }
    for (let i = strikes.length - 1; i >= 0; i--) if (strikes[i].done) strikes.splice(i, 1);
    return { active: strikes.length > 0, flash: Math.min(1.2, flash), flashAt };
  };

  return { canvas, resize, strike, draw, get active() { return strikes.length > 0; } };
}

// ---- thunder: 100% procedural per-strike synthesis (Few 1969, Uman) ----
// Every strike generates fresh waveforms, unique bolt distance/current, and discrete kink/branch arrivals
// directly from the simulated channel `s` — never replaying the same noise buffer or rhythm twice.
export function thunder() {
  let ac, master, dryBus, rumbleEq, volume = 0.5;

  const softClipCurve = () => {
    const n = 256, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = Math.tanh(((i * 2) / (n - 1) - 1) * 1.65);
    return curve;
  };

  const gainFor = (v) => (v <= 0 ? 0 : Math.pow(v, 1.35) * 1.3);

  const ready = () => {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      const sr = ac.sampleRate;

      master = ac.createGain();
      master.gain.value = gainFor(volume);
      master.connect(ac.destination);

      const limiter = ac.createDynamicsCompressor();
      limiter.threshold.value = -2.5;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.16;

      const sat = ac.createWaveShaper();
      sat.curve = softClipCurve();
      sat.oversample = '2x';
      sat.connect(limiter).connect(master);

      dryBus = ac.createGain();
      dryBus.gain.value = 0.95;
      dryBus.connect(sat);

      const shelf = ac.createBiquadFilter();
      shelf.type = 'lowshelf';
      shelf.frequency.value = 130;
      shelf.gain.value = 7.5;

      const peak = ac.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 60;
      peak.Q.value = 0.85;
      peak.gain.value = 5.5;

      rumbleEq = shelf;
      shelf.connect(peak).connect(sat);

      // Stereo atmospheric diffraction IR
      const irLen = Math.round(2.8 * sr);
      const ir = ac.createBuffer(2, irLen, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const t = i / sr;
          const env = Math.exp(-t * 1.25) * (0.62 + 0.38 * Math.sin(t * 7.2 + ch * 1.9));
          const damp = 0.025 + 0.16 * Math.exp(-t * 1.5);
          lp += damp * ((Math.random() * 2 - 1) - lp);
          d[i] = lp * env;
        }
      }
      const conv = ac.createConvolver();
      conv.buffer = ir;
      const wet = ac.createGain();
      wet.gain.value = 0.38;
      conv.connect(wet).connect(sat);
      dryBus._reverb = conv;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };

  // Freshly synthesized N-wave pulse buffer per strike (unique duration, asymmetry & roughness)
  const makeFreshNWave = (sr, peakCurrent) => {
    const dur = 0.038 + peakCurrent * 0.045;
    const len = Math.round(dur * sr);
    const b = ac.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    const rise = Math.max(2, Math.round((0.0008 + Math.random() * 0.0014) * sr));
    const body = Math.round(len * (0.58 + Math.random() * 0.16));
    const tail = Math.max(4, len - rise - body);
    const asym = 0.82 + Math.random() * 0.36;
    for (let i = 0; i < len; i++) {
      const jitter = (Math.random() * 2 - 1) * 0.06;
      if (i < rise) d[i] = (i / rise) + jitter * 0.3;
      else if (i < rise + body) d[i] = (1 - (1 + asym) * ((i - rise) / body)) + jitter;
      else d[i] = -asym * (1 - (i - rise - body) / tail) + jitter * 0.5;
    }
    return b;
  };

  // Freshly synthesized short noise burst (never reused across strikes)
  const makeFreshNoise = (sec, color = 'white') => {
    const sr = color === 'brown' ? 24000 : ac.sampleRate;
    const len = Math.round(sec * sr);
    const b = ac.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    if (color === 'white') {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } else if (color === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
        d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.13));
        b6 = w * 0.115926;
      }
    } else {
      let l = 0;
      for (let i = 0; i < len; i++) {
        l = (l + 0.032 * (Math.random() * 2 - 1)) / 1.024;
        d[i] = Math.max(-1, Math.min(1, l * 4.4));
      }
    }
    return b;
  };

  const emitSegment = (at, panPos, distM, energy, broadside, nWaveBuf, noiseBuf) => {
    const p = ac.createStereoPanner();
    p.pan.value = Math.max(-0.85, Math.min(0.85, panPos));
    p.connect(rumbleEq);
    p.connect(dryBus._reverb);

    const cutoff = Math.max(90, Math.min(5200, 1450000 / Math.pow(distM, 1.07)));
    const amp = energy * broadside * Math.min(1.3, 440 / distM);

    const nw = ac.createBufferSource();
    const nwLp = ac.createBiquadFilter();
    const nwG = ac.createGain();
    nw.buffer = nWaveBuf;
    nw.playbackRate.value = Math.max(0.28, Math.min(1.4, (420 / distM) * (0.85 + Math.random() * 0.3)));
    nwLp.type = 'lowpass';
    nwLp.frequency.value = Math.min(2600, cutoff * 1.15);
    nwG.gain.setValueAtTime(amp * 0.95, at);
    nw.connect(nwLp).connect(nwG).connect(p);
    nw.start(at);
    nw.stop(at + 0.25);

    const dur = Math.min(1.8, 0.28 + (distM / 1100) * 0.95);
    const nSrc = ac.createBufferSource();
    const nLp = ac.createBiquadFilter();
    const nG = ac.createGain();
    nSrc.buffer = noiseBuf;
    nLp.type = 'lowpass';
    nLp.Q.value = distM < 600 ? 0.75 + Math.random() * 0.4 : 1.2 + Math.random() * 0.8;
    nLp.frequency.setValueAtTime(cutoff * (0.85 + Math.random() * 0.3), at);
    nLp.frequency.exponentialRampToValueAtTime(Math.max(46, cutoff * 0.26), at + dur);
    nG.gain.setValueAtTime(0, at);
    nG.gain.linearRampToValueAtTime(amp * (distM < 600 ? 0.55 : 0.92), at + (distM < 600 ? 0.003 : 0.035));
    nG.gain.exponentialRampToValueAtTime(0.001, at + dur);
    nSrc.connect(nLp).connect(nG).connect(distM < 600 ? dryBus : p);
    nSrc.start(at, Math.random() * Math.max(0.05, noiseBuf.duration - dur - 0.1));
    nSrc.stop(at + dur + 0.05);
  };

  const buildSegments = (s, zNear, cssW = 1280, cssH = 600) => {
    if (!s || !s.px || s.hit < 0) return null;
    const SCALE_M = (1700 + Math.random() * 900) / Math.max(240, cssH);
    const lx = cssW * (0.35 + Math.random() * 0.3) * SCALE_M;
    const ly = cssH * SCALE_M;
    const maxBelow = s.below?.[0] || 1;
    const segs = [];

    for (let j = 2; j < s.px.length; j += 7) {
      const isMain = s.main.has(j);
      const frac = Math.sqrt((s.below?.[j] || 1) / maxBelow);
      if (!isMain && frac < 0.22) continue;
      const q = s.parent[j];
      if (q < 0) continue;

      const xM = s.px[j] * SCALE_M;
      const yM = s.py[j] * SCALE_M;
      const dx = xM - lx, dy = yM - ly;
      const distM = Math.hypot(dx, dy, zNear);

      const tx = s.px[j] - s.px[q], ty = s.py[j] - s.py[q];
      const tLen = Math.hypot(tx, ty) || 1;
      const dot = (tx * dx + ty * dy) / (tLen * distM);
      const broadside = Math.sqrt(Math.max(0.25, 1 - 0.74 * dot * dot));

      segs.push({
        distM,
        delay: distM / 343.0,
        pan: Math.max(-0.85, Math.min(0.85, dx / (cssW * SCALE_M * 0.5))),
        energy: isMain ? 1.0 : 0.5 * frac,
        broadside,
      });
    }
    if (!segs.length) return null;
    const minDelay = Math.min(...segs.map((g) => g.delay));
    // Close strikes hit instantly; distant strikes carry a brief natural propagation gap (up to ~0.26s)
    const propOffset = Math.max(0, Math.min(0.26, (zNear - 220) / 2600));
    segs.forEach((g) => { g.relDelay = propOffset + (g.delay - minDelay); });
    return segs;
  };

  return {
    warm() { ready(); },
    setVolume(v) {
      volume = v;
      if (master && ac) master.gain.setTargetAtTime(gainFor(v), ac.currentTime, 0.05);
    },
    play(pan, strokes, bolt, cssW, cssH) {
      if (volume <= 0) return;
      if (!ready()) return;

      const t0 = ac.currentTime;
      // Each strike has a fresh distance & peak current -> close whip-crack vs mid-range peal vs distant roll
      const zNear = 150 + Math.random() * 680;
      const peakCurrent = 0.35 + Math.random() * 0.65;

      const nWaveBuf = makeFreshNWave(ac.sampleRate, peakCurrent);
      const crackBuf = makeFreshNoise(2.2, 'white');
      const pinkBuf = makeFreshNoise(3.5, 'pink');

      const segs = buildSegments(bolt, zNear, cssW, cssH);
      if (segs) {
        segs.forEach((g) => {
          emitSegment(t0 + g.relDelay, g.pan, g.distM, g.energy, g.broadside, nWaveBuf, g.distM < 620 ? crackBuf : pinkBuf);
        });
        strokes.slice(1).forEach((k) => {
          segs
            .filter((g) => g.relDelay < 0.75 && g.energy > 0.8)
            .slice(0, 3)
            .forEach((g) => emitSegment(t0 + k.t + g.relDelay * 0.4, g.pan, g.distM, 0.65 * k.a, g.broadside, nWaveBuf, crackBuf));
        });
      }

      // Unique per-strike rolling cloud-reflection tail (fresh 24kHz stereo brown noise + randomized swells)
      const len = 3.6 + Math.random() * 2.8;
      const brownL = makeFreshNoise(len + 0.2, 'brown');
      const brownR = makeFreshNoise(len + 0.2, 'brown');
      const merger = ac.createChannelMerger(2);
      const rumbleOut = ac.createGain();
      rumbleOut.gain.value = 0.75 + peakCurrent * 0.45;
      merger.connect(rumbleOut);
      rumbleOut.connect(rumbleEq);
      rumbleOut.connect(dryBus._reverb);

      [brownL, brownR].forEach((buf, ch) => {
        const src = ac.createBufferSource();
        const lp = ac.createBiquadFilter();
        const g = ac.createGain();
        const chDelay = 0.04 + ch * (0.04 + Math.random() * 0.08);
        src.buffer = buf;
        lp.type = 'lowpass';
        lp.Q.value = 1.1 + Math.random() * 0.9;
        lp.frequency.setValueAtTime(210 + Math.random() * 170, t0 + chDelay);
        lp.frequency.exponentialRampToValueAtTime(38 + Math.random() * 22, t0 + chDelay + len);

        g.gain.setValueAtTime(0, t0);
        g.gain.setValueAtTime(0.0001, t0 + chDelay);
        g.gain.linearRampToValueAtTime(0.55 + Math.random() * 0.45, t0 + chDelay + 0.12 + Math.random() * 0.14);
        for (let t = t0 + chDelay + 0.22; t < t0 + chDelay + len - 0.35;) {
          t += 0.2 + Math.random() * 0.55;
          // Distinct swells AND deep quiet valleys so each strike has its own cadence
          const swell = (0.12 + Math.random() * 0.88) * Math.exp(-(t - t0 - chDelay) / (len * (0.38 + Math.random() * 0.22)));
          g.gain.linearRampToValueAtTime(swell, t);
        }
        g.gain.linearRampToValueAtTime(0, t0 + chDelay + len);
        src.connect(lp).connect(g).connect(merger, 0, ch);
        src.start(t0 + chDelay);
        src.stop(t0 + chDelay + len + 0.05);
      });
    },
  };
}
