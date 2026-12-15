import * as THREE from 'three';
import type { CardConfig, CardText } from '../config/types';
import { loadLayer } from '../art/load';
import { addBokeh, addCandles, addDust, addEnvironment, addLights, addScatter, addTable } from './ambience';
import { CARD, buildCard } from './card';
import { createPost } from './post';
import { createFlock, createSparks } from './particles';
import { artMaterial, baseMaterial, coverMaterial } from './sheets';
import { isPhone, reduceMotion } from './kit';
import { disposeScene } from './dispose';
import { polaroidTexture } from './photo';

export interface SceneEvents {
  /** Fully open: show the note and encore buttons. */
  opened(): void;
  /** Most of the way open: show the headline. */
  nearlyOpen(): void;
  /** Fully closed again. */
  closed(): void;
  /** The viewer started dragging. */
  dragged(): void;
}

export interface CardController {
  open(): void;
  close(): void;
  encore(): void;
  /** Snap to open without the celebration (the editor preview rebuilds the scene on every edit). */
  jump(): void;
  /** `auto`: open/close animate on their own. `scrub`: the caller drives the opening with setProgress. */
  setMode(mode: 'auto' | 'scrub'): void;
  /** 0 (closed) to 1 (open); only used in scrub mode. Crossing 1 fires the celebration once. */
  setProgress(t: number): void;
  /** Skip rendering while the canvas is off screen; the loop resumes where it was. */
  setPaused(paused: boolean): void;
  /** Stops the loop and frees the GPU: geometry, materials, textures, render targets, the WebGL context. */
  dispose(): void;
}

const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);

/** Loads the art and builds the scene. Throws when WebGL or the art is unavailable. */
export async function createCardScene(canvas: HTMLCanvasElement, cfg: CardConfig, text: CardText, on: SceneEvents): Promise<CardController> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const foil = cfg.theme.scene.foilDetect;
  const [backTex, ...layerTex] = await Promise.all([
    loadLayer({ ...cfg.backdrop, keyed: false }, foil, aniso),
    ...cfg.layers.map(l => loadLayer(l, foil, aniso)),
  ]);

  // a photo that fails to load must not break the card: it just leaves out the polaroid
  const photoTex = cfg.photo ? await polaroidTexture(cfg.photo.url, cfg.photo.focus, aniso).catch(e => { console.warn('[popup-card] photo:', e); return undefined; }) : undefined;

  renderer.setPixelRatio(Math.min(devicePixelRatio, isPhone ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const pr = renderer.getPixelRatio();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(cfg.theme.scene.background);
  scene.fog = new THREE.Fog(cfg.theme.scene.background, 11, 30);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

  addEnvironment(renderer, scene, cfg.theme.scene.room);
  const lights = addLights(scene, cfg);
  addTable(scene, cfg, aniso);
  const candles = cfg.scene.candles ? addCandles(scene, cfg) : null;
  addBokeh(scene);
  const dust = cfg.scene.dust ? addDust(scene, pr, lights.key.position) : null;
  if (cfg.scene.scatter) addScatter(scene, cfg.scene.scatter, CARD.W, CARD.D);

  const backdrop = artMaterial(backTex, false);
  const layers = cfg.layers.map((l, i) => ({ cfg: l, tex: layerTex[i], mat: artMaterial(layerTex[i], true) }));
  const card = buildCard(scene, {
    cover: coverMaterial(cfg, text, aniso),
    base: baseMaterial(cfg, text, aniso),
    backdrop,
    edge: cfg.theme.scene.edge,
    layers,
    stars: cfg.backdrop.stars ?? 0,
    pixelRatio: pr,
    photo: photoTex,
  });

  const origin = new THREE.Vector3(0, 1.1, 0.9);
  const sparks = createSparks(scene, pr);
  const flocks = cfg.celebration.particles.map(spec => createFlock(scene, spec, origin, card.floorAt, sparks));
  const { helix: helixIdx, rain: rainIdx } = cfg.celebration;

  const post = (() => { try { return createPost(renderer, scene, camera); } catch (e) { console.warn(e); return null; } })();
  renderer.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;

  // ---------- camera ----------
  let yaw = 0, pitchAdj = 0, dist = 8, punch = 0;
  const target = new THREE.Vector3();
  const resize = () => {
    const w = innerWidth, h = innerHeight, asp = w / h;
    renderer.setSize(w, h, false); camera.aspect = asp; camera.updateProjectionMatrix();
    dist = Math.min(15.5, 8.6 * Math.max(1, 1.2 / asp) ** 0.75);
    post?.setSize(w, h);
  };
  addEventListener('resize', resize); resize();
  let stopped = false, paused = false, frame = 0;
  const lerp = THREE.MathUtils.lerp;
  const placeCamera = (t: number, time: number) => {
    const pitch = lerp(1.08, 0.3, t) + pitchAdj;
    const sway = reduceMotion ? 0 : Math.sin(time * 0.21) * 0.09 * (0.3 + t * 0.7);
    const k = lerp(1, 0.93, t) * (1 - punch * 0.05);
    target.set(0, lerp(0, 1.12, t), lerp(1.2, 0.75, t));
    const y = yaw + lerp(-0.4, 0.1, t) + sway;
    camera.position.set(
      target.x + Math.sin(y) * Math.cos(pitch) * dist * k,
      target.y + Math.sin(pitch) * dist * k + (reduceMotion ? 0 : Math.sin(time * 0.33) * 0.05),
      target.z + Math.cos(y) * Math.cos(pitch) * dist * k,
    );
    camera.lookAt(target);
  };

  // drag to look
  let drag: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); on.dragged(); };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    yaw = THREE.MathUtils.clamp(yaw - (e.clientX - drag.x) * 0.005, -0.75, 0.75);
    pitchAdj = THREE.MathUtils.clamp(pitchAdj + (e.clientY - drag.y) * 0.003, -0.18, 0.35);
    drag = { x: e.clientX, y: e.clientY };
  };
  const endDrag = () => { drag = null; };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);

  // ---------- open / close / encore ----------
  let mode: 'auto' | 'scrub' = 'auto', scrubT = 0;
  let quiet = false, prog = 0, goal = 0, raining = false, rainAcc = 0, flare = 0, headline = false;
  const DUR = reduceMotion ? 0.001 : 3.4;
  const celebrate = () => {
    if (!reduceMotion) flocks.forEach((f, i) => (i === helixIdx ? f.helix(Math.round(cfg.celebration.particles[i].count * 0.75)) : f.burst(Math.round(cfg.celebration.particles[i].count * 0.25))));
    flare = 1; punch = 1;
  };
  const reset = () => { raining = false; headline = false; flocks.forEach(f => f.clear()); };
  const ctl: CardController = {
    open() { goal = 1; },
    close() { goal = 0; reset(); },
    encore: celebrate,
    jump() { goal = prog = 1; quiet = true; },
    setMode(m) { mode = m; if (m === 'scrub') scrubT = prog; else goal = prog > 0.5 ? 1 : 0; },
    setProgress(t) { scrubT = THREE.MathUtils.clamp(t, 0, 1); },
    setPaused(p) {
      if (p === paused || stopped) return;
      paused = p;
      if (paused) cancelAnimationFrame(frame);
      else { timer.reset(); frame = requestAnimationFrame(loop); }
    },
    dispose() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(frame);
      removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', endDrag); canvas.removeEventListener('pointercancel', endDrag);
      timer.dispose();
      post?.dispose();
      disposeScene(scene);
      for (const t of [backTex, ...layerTex]) { t.map.dispose(); t.orm.dispose(); t.glow?.dispose(); }
      renderer.dispose();
      renderer.forceContextLoss();
      if (import.meta.env.DEV) delete (window as unknown as { __three?: unknown }).__three;
    },
  };

  const timer = new THREE.Timer();
  const loop = (now?: number) => {
    if (stopped || paused) return;
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.05), time = timer.getElapsed();
    const before = prog;
    if (mode === 'scrub') {
      prog = goal = scrubT;
      // scrubbed back from fully open: stop the rain and hide the headline, like close()
      if (before === 1 && prog < 1) { raining = false; flocks.forEach(f => f.clear()); }
      if (prog <= 0.8) headline = false;
    } else if (goal > prog) prog = Math.min(goal, prog + dt / DUR); else if (goal < prog) prog = Math.max(goal, prog - (dt / DUR) * 1.4);
    if (before < 1 && prog === 1) { raining = !quiet; if (!quiet) celebrate(); quiet = false; on.opened(); }
    if ((mode === 'scrub' || goal === 1) && prog > 0.8 && !headline) { headline = true; on.nearlyOpen(); }
    if (before > 0 && prog === 0 && goal === 0) on.closed();
    const e = ease(prog);
    card.setOpen((e * Math.PI) / 2);
    punch = Math.max(0, punch - dt * 1.2);
    placeCamera(e, time);

    flare = Math.max(0, flare - dt * 0.6);
    const lit = THREE.MathUtils.smoothstep(prog, 0.55, 1);
    lights.inner.intensity = lit * (0.2 + flare * 0.4) * lights.innerScale;
    card.stars.uniforms.uTime.value = time; card.stars.uniforms.uOn.value = lit;
    if (backTex.glow) backdrop.emissiveIntensity = 0.15 + lit * (cfg.backdrop.glowIntensity ?? 1.4);
    for (const L of layers) {
      if (!L.tex.glow) continue;
      const gi = L.cfg.glowIntensity ?? 2;
      L.mat.emissiveIntensity = L.cfg.flicker
        ? lit * (gi + Math.sin(time * 3.1) * 0.35 + Math.sin(time * 7.3) * 0.2) * (1 + flare * 1.2)
        : lit * (gi + flare);
    }
    if (post) post.bloom.strength = 0.7 + flare * 0.4;

    candles?.(time);
    dust?.(time);
    if (raining && !reduceMotion && rainIdx !== undefined && flocks[rainIdx]) {
      rainAcc += dt;
      while (rainAcc > 0.35) { rainAcc -= 0.35; flocks[rainIdx].rain(); }
    }
    flocks.forEach(f => f.update(dt, time));
    sparks.update(dt);

    if (post) post.render(dt, time); else renderer.render(scene, camera);
    frame = requestAnimationFrame(loop);
  };
  loop();
  if (import.meta.env.DEV) Object.assign(window, { __three: { scene, renderer, post, lights } });
  return ctl;
}
