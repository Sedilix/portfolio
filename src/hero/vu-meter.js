// Studio LED VU meter on the lanyard pass driven by real Web Audio API analysis.
// Plays public/audio/underscore.mp3 ("Underscore" by Made With Monsters) at a tasteful background level.
// LEDs transition green -> amber -> red with a decaying peak-hold LED when peaking.
const strip = document.querySelector('.serial-strip');
const btn = strip?.querySelector('.vu-toggle');
const barsWrap = strip?.querySelector('.vu-bars');
const audioSrc = strip?.dataset.audio;

if (strip && btn && barsWrap && audioSrc) {
  const SEGMENTS = 28;
  const leds = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const el = document.createElement('i');
    const ratio = i / (SEGMENTS - 1);
    el.className = ratio >= 0.85 ? 'led red' : ratio >= 0.65 ? 'led amber' : 'led green';
    barsWrap.appendChild(el);
    leds.push(el);
  }

  const audio = new Audio(audioSrc);
  audio.loop = true;
  audio.volume = 0.35;
  audio.preload = 'metadata';

  let ctx = null, analyser = null, data = null;
  let playing = false, raf = 0, peakIdx = -1, peakHold = 0, smoothLevel = 0;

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
    // Compute RMS + transient peak for responsive studio VU ballistics
    let sumSq = 0, maxAmp = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sumSq += v * v;
      const a = Math.abs(v);
      if (a > maxAmp) maxAmp = a;
    }
    const rms = Math.sqrt(sumSq / data.length);
    // Blend RMS and peak, scaled so hot choruses kiss the red peak LEDs
    const rawLevel = Math.min(1, rms * 2.6 + maxAmp * 0.42);
    smoothLevel = rawLevel > smoothLevel
      ? smoothLevel + (rawLevel - smoothLevel) * 0.55   // fast attack
      : smoothLevel + (rawLevel - smoothLevel) * 0.16;  // smooth release
    window.__audioEnergy = { level: smoothLevel, peak: maxAmp };

    const litCount = Math.round(smoothLevel * SEGMENTS);
    if (litCount >= peakIdx) {
      peakIdx = litCount - 1;
      peakHold = 18; // hold peak LED briefly
    } else if (peakHold > 0) {
      peakHold--;
    } else if (peakIdx >= 0) {
      peakIdx = Math.max(-1, peakIdx - 0.35);
    }

    const peakInt = Math.floor(peakIdx);
    for (let i = 0; i < SEGMENTS; i++) {
      const on = i < litCount;
      const isPeak = i === peakInt && peakInt >= 0;
      leds[i].classList.toggle('on', on);
      leds[i].classList.toggle('peak', isPeak);
    }

    raf = requestAnimationFrame(tick);
  };

  const setPlayingUI = (state) => {
    playing = state;
    strip.classList.toggle('playing', state);
    btn.setAttribute('aria-pressed', String(state));
    btn.setAttribute('aria-label', state ? 'Pause Living The Dream' : 'Play Living The Dream');
    if (state && !document.hidden) {
      if (!raf) raf = requestAnimationFrame(tick);
    } else {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      clearLeds();
    }
  };

  const toggle = async () => {
    if (playing) {
      audio.pause();
      setPlayingUI(false);
      return;
    }
    try {
      ensureAudioGraph();
      if (ctx?.state === 'suspended') await ctx.resume();
      await audio.play();
      setPlayingUI(true);
    } catch {
      btn.title = 'Add public/audio/underscore.mp3 to enable playback';
      setPlayingUI(false);
    }
  };

  // Prevent badge drag when clicking the audio meter / play button
  const stopDrag = (e) => e.stopPropagation();
  btn.addEventListener('pointerdown', stopDrag);
  barsWrap.addEventListener('pointerdown', stopDrag);
  btn.addEventListener('click', toggle);
  barsWrap.addEventListener('click', toggle);

  document.addEventListener('visibilitychange', () => {
    if (!playing) return;
    if (document.hidden) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    } else if (!raf) {
      raf = requestAnimationFrame(tick);
    }
  });
}
