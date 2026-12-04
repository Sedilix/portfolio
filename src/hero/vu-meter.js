// Studio LED VU meter on the lanyard pass driven by real Web Audio API analysis.
// Supports a multi-track playlist (Living The Dream, The Colors That I Paint Around You)
// with auto-advance, next-track skip, green -> amber -> red LEDs, and peak-hold.
const strip = document.querySelector('.serial-strip');
const btn = strip?.querySelector('.vu-toggle');
const nextBtn = strip?.querySelector('.vu-next');
const barsWrap = strip?.querySelector('.vu-bars');

let tracks = [];
try {
  tracks = JSON.parse(strip?.dataset.tracks || '[]');
} catch {
  tracks = [];
}

if (strip && btn && barsWrap && tracks.length > 0) {
  const SEGMENTS = 26;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STEP = 5;
  const BAR_W = 3.2;
  const VIEW_W = (SEGMENTS - 1) * STEP + BAR_W;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'vu-svg');
  svg.setAttribute('viewBox', `0 0 ${VIEW_W} 11`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('shape-rendering', 'geometricPrecision');
  svg.setAttribute('aria-hidden', 'true');

  const leds = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const el = document.createElementNS(SVG_NS, 'rect');
    const ratio = i / (SEGMENTS - 1);
    const zone = ratio >= 0.85 ? 'red' : ratio >= 0.65 ? 'amber' : 'green';
    el.setAttribute('class', `led ${zone}`);
    el.setAttribute('x', String(i * STEP));
    el.setAttribute('y', '0.5');
    el.setAttribute('width', String(BAR_W));
    el.setAttribute('height', '10');
    el.setAttribute('rx', '0.8');
    svg.appendChild(el);
    leds.push(el);
  }
  barsWrap.appendChild(svg);

  let trackIdx = 0;
  const audio = new Audio(tracks[0].src);
  audio.volume = 0.35;
  audio.preload = 'metadata';

  let ctx = null, analyser = null, data = null;
  let playing = false, raf = 0, peakIdx = -1, peakHold = 0, smoothLevel = 0;

  const syncTitles = () => {
    const t = tracks[trackIdx];
    const nextT = tracks[(trackIdx + 1) % tracks.length];
    btn.title = t.title;
    barsWrap.title = t.title;
    btn.setAttribute('aria-label', playing ? `Pause ${t.title}` : `Play ${t.title}`);
    if (nextBtn) nextBtn.title = `Next: ${nextT.title}`;
  };

  const ensureAudioGraph = () => {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const src = ctx.createMediaElementSource(audio);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    src.connect(analyser);
    analyser.connect(ctx.destination);
    data = new Uint8Array(analyser.fftSize);
  };

  const clearLeds = () => {
    leds.forEach((el) => { el.classList.remove('on', 'peak'); });
    peakIdx = -1;
    smoothLevel = 0;
    window.__audioEnergy = { level: 0, peak: 0 };
  };

  const tick = () => {
    raf = 0;
    if (!playing || document.hidden || !analyser || !data) return;

    analyser.getByteTimeDomainData(data);
    let sumSq = 0, maxAmp = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sumSq += v * v;
      const a = Math.abs(v);
      if (a > maxAmp) maxAmp = a;
    }
    const rms = Math.sqrt(sumSq / data.length);
    const rawLevel = Math.min(1, rms * 2.6 + maxAmp * 0.42);
    smoothLevel = rawLevel > smoothLevel
      ? smoothLevel + (rawLevel - smoothLevel) * 0.55
      : smoothLevel + (rawLevel - smoothLevel) * 0.16;
    window.__audioEnergy = { level: smoothLevel, peak: maxAmp };

    const litCount = Math.round(smoothLevel * SEGMENTS);
    if (litCount >= peakIdx) {
      peakIdx = litCount - 1;
      peakHold = 18;
    } else if (peakHold > 0) {
      peakHold--;
    } else if (peakIdx >= 0) {
      peakIdx = Math.max(-1, peakIdx - 0.35);
    }

    const peakInt = Math.floor(peakIdx);
    for (let i = 0; i < SEGMENTS; i++) {
      leds[i].classList.toggle('on', i < litCount);
      leds[i].classList.toggle('peak', i === peakInt && peakInt >= 0);
    }

    raf = requestAnimationFrame(tick);
  };

  const setPlayingUI = (state) => {
    playing = state;
    strip.classList.toggle('playing', state);
    btn.setAttribute('aria-pressed', String(state));
    syncTitles();
    if (state && !document.hidden) {
      if (!raf) raf = requestAnimationFrame(tick);
    } else {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      clearLeds();
    }
  };

  const playCurrent = async () => {
    try {
      ensureAudioGraph();
      if (ctx?.state === 'suspended') await ctx.resume();
      await audio.play();
      setPlayingUI(true);
    } catch {
      setPlayingUI(false);
    }
  };

  const toggle = async () => {
    if (playing) {
      audio.pause();
      setPlayingUI(false);
      return;
    }
    await playCurrent();
  };

  const nextTrack = async () => {
    trackIdx = (trackIdx + 1) % tracks.length;
    audio.src = tracks[trackIdx].src;
    syncTitles();
    await playCurrent();
  };

  audio.addEventListener('ended', () => {
    nextTrack();
  });

  const stopDrag = (e) => e.stopPropagation();
  btn.addEventListener('pointerdown', stopDrag);
  barsWrap.addEventListener('pointerdown', stopDrag);
  nextBtn?.addEventListener('pointerdown', stopDrag);

  btn.addEventListener('click', toggle);
  barsWrap.addEventListener('click', toggle);
  nextBtn?.addEventListener('click', nextTrack);

  syncTitles();

  document.addEventListener('visibilitychange', () => {
    if (!playing) return;
    if (document.hidden) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    } else if (!raf) {
      raf = requestAnimationFrame(tick);
    }
  });
}
