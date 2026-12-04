// Physical 3D Blender-sculpted bougainvillea branch (public/models/branch.glb) rendered
// as a real interactive Three.js foreground 3D asset.
// Obeys all ThreeUI Canvas Craft lifecycle laws (IntersectionObserver, visibilitychange,
// ResizeObserver, DPR caps, and reduced-motion settled frame).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const hero = document.querySelector('.hero');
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
  renderer.toneMappingExposure = 1.25;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  camera.position.set(0, 0, 5.2);

  // Studio + Supertree golden rim lighting matching the fine-art poster
  scene.add(new THREE.HemisphereLight(0xf6e6c8, 0x101522, 0.95));

  const keyLight = new THREE.DirectionalLight(0xffdfb0, 2.8);
  keyLight.position.set(-3.2, 2.4, 3.8);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xd6b479, 1.9);
  rimLight.position.set(2.5, 1.8, -2.0);
  scene.add(rimLight);

  const fillLight = new THREE.PointLight(0xff7b54, 1.4, 8);
  fillLight.position.set(-1.4, -0.6, 2.2);
  scene.add(fillLight);

  // Pivot anchored at right edge so the entire physical 3D branch sways & bends naturally
  const pivot = new THREE.Group();
  scene.add(pivot);

  let branchObj = null;
  const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = reducedMQ.matches;
  let inView = true, raf = 0;
  let targetPtrX = 0.5, targetPtrY = 0.5, ptrX = 0.5, ptrY = 0.5;
  const t0 = performance.now();

  const positionBranch = () => {
    const w = Math.max(1, hero.clientWidth);
    const h = Math.max(1, hero.clientHeight);
    const aspect = w / h;
    const visH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * camera.position.z;
    const visW = visH * aspect;

    // Anchor cleanly at the right edge, framing the mid-right Supertree / obsidian border without blocking Marina Bay Sands
    const scale = w < 640 ? 0.36 : Math.min(0.56, visH * 0.175);
    pivot.position.set(visW * 0.5 + 0.06 * scale, visH * 0.04, 0.25);
    pivot.scale.setScalar(scale);
  };

  const renderFrame = (elapsed) => {
    if (branchObj) {
      const m = reduced ? 0 : 1;
      const audio = reduced ? 0 : (window.__audioEnergy?.level || 0);
      // Organic 3D wind sway + interactive 3D mouse rotation & brush bend
      const windZ = Math.sin(elapsed * 1.15 * m) * 0.045 + Math.cos(elapsed * 0.7 * m) * 0.02;
      const windY = Math.cos(elapsed * 0.9 * m) * 0.06;
      const windX = Math.sin(elapsed * 0.8 * m) * 0.03;

      const mouseYaw = (ptrX - 0.5) * 0.34 * m;
      const mousePitch = (ptrY - 0.5) * 0.26 * m;

      // Extra spring bend when cursor approaches the right-side branch
      const dx = ptrX - 0.86, dy = ptrY - 0.55;
      const prox = Math.exp(-(dx * dx + dy * dy) * 14.0) * m;

      pivot.rotation.set(
        windX + mousePitch * 0.7 + dy * prox * 0.35,
        windY - mouseYaw + dx * prox * 0.28,
        windZ - prox * 0.09 + audio * 0.055 * Math.sin(elapsed * 6.0)
      );
      keyLight.intensity = 2.8 + audio * 1.1;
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
    // Rotate from glTF Y-up back toward the camera so the sculpted 3D 5-petal blossoms face outward
    branchObj.rotation.set(Math.PI * 0.42, 0, -0.14);
    // Offset mesh so its right-side root sits at pivot origin (0,0,0)
    branchObj.position.set(-1.75, 0.1, 0);
    pivot.add(branchObj);
    measure();
    renderFrame(0);
    syncLoop();
  }, undefined, (err) => {
    console.warn('branch-3d:', err);
  });
}
