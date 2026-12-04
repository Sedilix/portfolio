// Swings the badge on its lanyard: a small Verlet simulation (two rope strands + a rigid card).
// Drag it, throw it, let go. Reduced motion: it just hangs still.
const hero = document.querySelector('.hero');
const badge = hero?.querySelector('.badge');
const cord = hero?.querySelector('.cord');
if (badge && cord) document.fonts.ready.then(start);

function start() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const strands = [...cord.querySelectorAll('g')].map((g) => [...g.querySelectorAll('path')]);
  const N = 12, GRAVITY = 2400, STEP = 1 / 120;
  let rest, h, segLen, anchors, ropes, T, B, drag = null, dragged = false, tilt = 0, tiltX = 0, acc = 0, last = 0, time = 0, raf = 0;

  const point = (x, y, w) => ({ x, y, px: x, py: y, w });
  function measure() {
    cord.setAttribute('viewBox', `0 0 ${hero.clientWidth} ${hero.clientHeight}`);
    rest = { x: badge.offsetLeft, y: badge.offsetTop }; // the clasp; offsets ignore the transform
    h = badge.offsetHeight;
    const spread = Math.min(70, hero.clientWidth * 0.05);
    anchors = [-spread, spread].map((dx) => point(rest.x + dx, -40, 0));
    segLen = (Math.hypot(spread, rest.y + 40) * 1.02) / N;
    T = point(rest.x, rest.y, 0.3);
    B = point(rest.x, rest.y + h, 0.3);
    if (!still) B.px -= 9; // a little nudge so it arrives swinging
    ropes = anchors.map((a) => [a, ...Array.from({ length: N - 1 }, (_, i) => point(a.x + (T.x - a.x) * (i + 1) / N, a.y + (T.y - a.y) * (i + 1) / N, 1)), T]);
  }

  function link(a, b, len, slack) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    if (slack && d <= len) return; // a rope can go slack but not stretch
    const k = (d - len) / d / (a.w + b.w);
    a.x += dx * k * a.w; a.y += dy * k * a.w;
    b.x -= dx * k * b.w; b.y -= dy * k * b.w;
  }
  const frame = () => { const ux = (B.x - T.x) / h, uy = (B.y - T.y) / h; return { ux, uy, rx: uy, ry: -ux }; };

  function step(dt) {
    time += dt;
    const wind = Math.sin(time * 0.6) * 28 + Math.sin(time * 1.7 + 1) * 10;
    for (const p of [...ropes[0].slice(1, -1), ...ropes[1].slice(1, -1), T, B]) {
      const vx = Math.max(-40, Math.min(40, (p.x - p.px) * 0.99)), vy = Math.max(-40, Math.min(40, (p.y - p.py) * 0.99));
      p.px = p.x; p.py = p.y;
      p.x += vx + (p === B ? wind * dt * dt : 0);
      p.y += vy + GRAVITY * dt * dt;
    }
    for (let i = 0; i < 16; i++) {
      if (drag) { // move the card so the grabbed spot stays under the pointer
        const { ux, uy, rx, ry } = frame();
        const dx = drag.x - (T.x + rx * drag.gx + ux * drag.gy), dy = drag.y - (T.y + ry * drag.gx + uy * drag.gy);
        T.x += dx; T.y += dy; B.x += dx; B.y += dy;
      }
      for (const r of ropes) for (let j = 0; j < N; j++) link(r[j], r[j + 1], segLen, true);
      link(T, B, h, false);
    }
  }

  function draw() {
    const angle = Math.atan2(B.y - T.y, B.x - T.x) - Math.PI / 2;
    tilt += (Math.max(-50, Math.min(50, -(T.x - T.px) * 4)) - tilt) * 0.1;      // swinging sideways turns the card about its height
    tiltX += (Math.max(-30, Math.min(30, (T.y - T.py) * 3)) - tiltX) * 0.1;     // and moving up or down about its width
    badge.style.transform = `translate(-50%, 0) translate3d(${T.x - rest.x}px, ${T.y - rest.y}px, 0) rotate(${angle}rad) rotateY(${tilt}deg) rotateX(${tiltX}deg)`;
    const cx = (T.x + B.x) * 0.5, cy = (T.y + B.y) * 0.5;
    const nx = cx / (hero.clientWidth || 1), ny = cy / (hero.clientHeight || 1);
    const angleDeg = (angle * 180) / Math.PI;
    // Physical light from upper-right: reflection sweeps across the glass with position, swing angle, and 3D tilt.
    const gx = Math.max(0, Math.min(100, 50 + (0.55 - nx) * 75 - (tilt / 50) * 55 - angleDeg * 0.9));
    const gy = Math.max(0, Math.min(100, 50 + (0.4 - ny) * 60 + (tiltX / 30) * 45));
    const gAng = 118 - angleDeg * 0.85 + tilt * 0.5;
    const gOp = Math.max(0.38, Math.min(1.15, 0.52 + nx * 0.55 + Math.abs(tilt) / 65));
    badge.style.setProperty('--ry', (tilt / 50).toFixed(3));
    badge.style.setProperty('--glare-x', `${gx.toFixed(1)}%`);
    badge.style.setProperty('--glare-y', `${gy.toFixed(1)}%`);
    badge.style.setProperty('--glare-ang', `${gAng.toFixed(1)}deg`);
    badge.style.setProperty('--glare-op', gOp.toFixed(3));
    const { ux, uy } = frame();
    const endX = T.x + ux * 5, endY = T.y + uy * 5;
    ropes.forEach((r, i) => {
      let d = `M${r[0].x} ${r[0].y}`;
      for (let j = 1; j < r.length - 1; j++) d += `Q${r[j].x} ${r[j].y} ${(r[j].x + r[j + 1].x) / 2} ${(r[j].y + r[j + 1].y) / 2}`;
      d += `L${endX} ${endY}`;
      strands[i].forEach((p) => p.setAttribute('d', d));
    });
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    acc += Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    draw();
  }

  const local = (e) => { const r = hero.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  if (!still) {
    badge.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const p = local(e), { ux, uy, rx, ry } = frame(), ox = p.x - T.x, oy = p.y - T.y;
      drag = { ...p, gx: ox * rx + oy * ry, gy: ox * ux + oy * uy, sx: e.clientX, sy: e.clientY };
      dragged = false;
      hero.classList.add('dragging');
    });
    // Listen on window, not with pointer capture, so a plain click still reaches the link under it.
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      Object.assign(drag, local(e));
      dragged ||= Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6;
    });
    const end = () => { drag = null; hero.classList.remove('dragging'); };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    badge.addEventListener('click', (e) => { if (dragged) { e.preventDefault(); dragged = false; } }, true);
    badge.addEventListener('dragstart', (e) => e.preventDefault());
  }

  measure();
  hero.classList.add('live');
  draw();
  new ResizeObserver(() => { measure(); draw(); }).observe(hero);
  if (!still) new IntersectionObserver(([e]) => {
    cancelAnimationFrame(raf);
    last = 0;
    if (e.isIntersecting) raf = requestAnimationFrame(tick);
  }).observe(hero);
}
