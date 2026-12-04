// Physical 3D Blender-sculpted bougainvillea branch (public/models/branch.glb) rendered
// as a real interactive Three.js foreground 3D asset.
// Obeys all ThreeUI Canvas Craft lifecycle laws (IntersectionObserver, visibilitychange,
// ResizeObserver, DPR caps, and reduced-motion settled frame).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const hero = document.querySelector('.hero');
const artEl = hero?.querySelector('.poster-art');
const canvas = hero?.querySelector('canvas.branch-3d');
const modelUrl = canvas?.dataset.model;

if (hero && canvas && modelUrl) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  camera.position.set(0, 0, 5.2);

  // Fine-art gongbi lighting: warm Supertree golden key from upper-left, deep obsidian shadow fill
  scene.add(new THREE.HemisphereLight(0xf0dfc0, 0x090d16, 0.58));

  const keyLight = new THREE.DirectionalLight(0xffdca8, 1.75);
  keyLight.position.set(-2.8, 2.2, 3.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xd6b479, 1.25);
  rimLight.position.set(2.2, 1.6, -2.2);
  scene.add(rimLight);

  const fillLight = new THREE.PointLight(0xa8202c, 0.48, 7);
  fillLight.position.set(-1.2, -0.4, 2.0);
  scene.add(fillLight);

  // Pivot anchored at the exact Supertree / torn-edge UV coordinate on sg-poster.webp
  const pivot = new THREE.Group();
  scene.add(pivot);

  let branchObj = null;
  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMQ.matches;
  let inView = true, raf = 0;
  let targetPtrX = 0.5, targetPtrY = 0.5, ptrX = 0.5, ptrY = 0.5;
  let anchorNormX = 0.92, anchorNormY = 0.36;
  const t0 = performance.now();

  const IMG_ASPECT = 3200 / 2389;
  const ANCHOR_UV_X = 1.008; // seamless emergence from the right frame edge into the Supertree
  const ANCHOR_UV_Y = 0.345; // original painted branch root height
  const Z_PLANE = 0.25;

  const positionBranch = () => {
    const heroRect = hero.getBoundingClientRect();
    const w = Math.max(1, heroRect.width);
    const h = Math.max(1, heroRect.height);

    const artRect = artEl ? artEl.getBoundingClientRect() : heroRect;
    const artOffX = artRect.left - heroRect.left;
    const artOffY = artRect.top - heroRect.top;
    const artW = Math.max(1, artRect.width);
    const artH = Math.max(1, artRect.height);

    // Match CSS `background-size: cover; background-position: right center;`
    const boxAsp = artW / artH;
    const drawW = boxAsp > IMG_ASPECT ? artW : artH * IMG_ASPECT;
    const drawH = boxAsp > IMG_ASPECT ? artW / IMG_ASPECT : artH;
    const offX = artW - drawW;
    const offY = (artH - drawH) * 0.5;

    const anchorPxX = artOffX + offX + ANCHOR_UV_X * drawW;
    const anchorPxY = artOffY + offY + ANCHOR_UV_Y * drawH;

    anchorNormX = anchorPxX / w;
    anchorNormY = anchorPxY / h;

    const ndcX = anchorNormX * 2 - 1;
    const ndcY = 1 - anchorNormY * 2;

    const dist = camera.position.z - Z_PLANE;
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * dist;
    const visW = visH * (w / h);

    // Scale so the 1.68-unit branch frames the Supertree trunk & torn seam cleanly without crossing Marina Bay Sands
    const worldPerPx = visW / w;
    const scale = (0.285 * drawW * worldPerPx) / 1.68;

    pivot.position.set(ndcX * visW * 0.5, ndcY * visH * 0.5, Z_PLANE);
    pivot.scale.setScalar(scale);
  };

  const renderFrame = (elapsed) => {
    if (branchObj) {
      const m = reduced ? 0 : 1;
      const audio = reduced ? 0 : (window.__audioEnergy?.level || 0);
      // Gentle organic 3D wind sway + interactive 3D mouse rotation & brush bend
      const windZ = Math.sin(elapsed * 1.15 * m) * 0.032 + Math.cos(elapsed * 0.68 * m) * 0.015;
      const windY = Math.cos(elapsed * 0.85 * m) * 0.048;
      const windX = Math.sin(elapsed * 0.75 * m) * 0.025;

      const mouseYaw = (ptrX - 0.5) * 0.28 * m;
      const mousePitch = (ptrY - 0.5) * 0.22 * m;

      // Subtle spring bend when cursor approaches the branch
      const dx = ptrX - (anchorNormX - 0.14);
      const dy = ptrY - (anchorNormY + 0.08);
      const prox = Math.exp(-(dx * dx + dy * dy) * 16.0) * m;

      pivot.rotation.set(
        windX + mousePitch * 0.65 + dy * prox * 0.30,
        windY - mouseYaw + dx * prox * 0.24,
        windZ - prox * 0.075 + audio * 0.045 * Math.sin(elapsed * 5.8)
      );
      keyLight.intensity = 1.75 + audio * 0.75;
    }
    renderer.render(scene, camera);
  };

  const measure = () => {
    const w = Math.max(1, hero.clientWidth);
    const h = Math.max(1, hero.clientHeight);
    const dpr = Math.min(devicePixelRatio || 1, w < 640 ? 1.5 : 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    positionBranch();
    if (reduced) renderFrame(0);
  };

  const tick = (now) => {
    raf = 0;
    if (!inView || document.hidden || reduced) return;
    ptrX += (targetPtrX - ptrX) * 0.07;
    ptrY += (targetPtrY - ptrY) * 0.07;
    renderFrame((now - t0) / 1000);
    raf = requestAnimationFrame(tick);
  };

  const syncLoop = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (reduced) {
      renderFrame(0);
      return;
    }
    if (inView && !document.hidden && branchObj) raf = requestAnimationFrame(tick);
  };

  addEventListener('pointermove', (e) => {
    if (reduced) return;
    const r = hero.getBoundingClientRect();
    if (e.clientY > r.bottom + 60) return;
    targetPtrX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(r.width, 1)));
    targetPtrY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(r.height, 1)));
  }, { passive: true });

  new ResizeObserver(measure).observe(hero);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncLoop();
  }).observe(hero);
  document.addEventListener('visibilitychange', syncLoop);
  reducedMQ.addEventListener('change', (e) => { reduced = e.matches; syncLoop(); });

  const loader = new GLTFLoader();
  loader.load(modelUrl, (gltf) => {
    branchObj = gltf.scene;
    // New fine-art branch.glb is exported natively in Y-up facing +Z with root at (0,0,0)
    pivot.add(branchObj);
    measure();
    renderFrame(0);
    syncLoop();
  }, undefined, (err) => {
    console.warn('branch-3d:', err);
  });
}
