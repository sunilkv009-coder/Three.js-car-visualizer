// Real-time view + "beauty on stop": when the car is still, the same renderer path traces and denoises it.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, equirectUV, float, interleavedGradientNoise, mx_fractal_noise_float, mix, normalize, positionWorld, reflector, screenCoordinate, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { RIGS, loadEnv, makeEnv, ownEnv } from './studio.js';
import { asset } from './files.js';
import { graphics } from './gpu.js';
import { bake, ensureAO, FLOOR, SPAN } from './bake.js';
import { boundsOf, eachMesh, spinner } from './import/normalize.js';
import { Switches } from './switches.js';
export { RIGS };

export async function createViewer(canvas, opts = {}) {
  const emit = opts.onStatus || (() => {}), changed = opts.onChange || (() => {}), assets = opts.assets || 'scenes/';
  // Browsers start WebGPU at small default limits; ask for what this graphics card really allows, so heavy cars fit.
  const card = opts.forceWebGL ? null : await graphics(), renderer = new THREE.WebGPURenderer({ canvas, antialias: true, ...(card ? { device: card.device } : { forceWebGL: true }) }); await renderer.init();
  const gpu = !!renderer.backend.isWebGPUBackend; renderer.setPixelRatio(Math.min(devicePixelRatio, opts.maxDpr || 2)); renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), still = new THREE.Scene(), camera = new THREE.PerspectiveCamera(22, 1, .05, 80), orbit = new OrbitControls(camera, canvas);
  Object.assign(orbit, { enableDamping: true, dampingFactor: .06, enablePan: false, maxPolarAngle: Math.PI / 2 - .02, autoRotateSpeed: 1.1 });
  let model = null, sw = null, parts = [], pairs = [], views = {}, spin = null, L = 5, H = 1.2; const twin = new THREE.Group(); still.add(twin);
  const stillFloor = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ roughness: .5 })); stillFloor.material.matte = true; stillFloor.position.y = -.002; still.add(stillFloor);

  // --- the car. Materials are shared by the live view and the path tracer.
  const prep = m => { const a = m.transparent; if (a) { m.depthWrite = !m.userData.glass && !!m.map ? false : !m.userData.glass; m.polygonOffset = !m.userData.glass; m.polygonOffsetFactor = -2; if (m.aoNode) { m.aoNode = null; m.needsUpdate = true; } } else if (!m.aoNode) { { const a = attribute('_ao', 'vec2').x.max(.02); m.aoNode = /^I_/.test(m.userData.original || m.name) || /leather|alcantara|fabric/.test(m.userData.kind) ? a.pow(.6) : a; } /* cabins get light bounced off their own surfaces */ m.depthWrite = true; m.needsUpdate = true; } for (const k of ['map', 'normalMap']) if (m[k] && m[k].anisotropy < 8) { m[k].anisotropy = 8; m[k].needsUpdate = true; } return m; };
  const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function sync() { if (!model) return; model.root.updateWorldMatrix(true, true); for (const [o, c] of pairs) { c.matrix.copy(o.matrixWorld); c.material = prep(o.material); c.visible = shown(o); } still.updateMatrixWorld(true); }
  function collect() { parts = []; twin.clear(); ensureAO(model.root); eachMesh(model.root, o => { prep(o.material); o.castShadow = !o.material.transparent; o.receiveShadow = true; parts.push(o); }, true); pairs = parts.map(o => { const c = new THREE.Mesh(o.geometry, o.material); c.matrixAutoUpdate = false; twin.add(c); return [o, c]; }); }
  function setModel(m) { if (model) scene.remove(model.root); model = m; scene.add(m.root); reset(); if (m.floor) { floorMap.image.data.set(m.floor); floorMap.needsUpdate = true; } else { floorMap.image.data.fill(255); floorMap.needsUpdate = true; } goto(views.hero, 0); }
  function reset() { spin = null; sw = new Switches(model, (k, d) => { if (k === 'change') changed(d); else if (k === 'cam') { if (d.pos) goto({ cam: d }); } else touch(k); }); model.root.updateWorldMatrix(true, true); if (model.wheels.length) spin = spinner(model.root, model.wheels, model.node); collect(); measure(); touch('vis'); }
  async function light(say) { const a = angle; if (spin) spin(angle = 0); const ok = await bake(renderer, model, sw, say); if (ok) { floorMap.image.data.set(model.floor); floorMap.needsUpdate = true; collect(); touch('vis'); } if (spin) spin(angle = a); return ok; }
  function measure() { const b = boundsOf(model.root); L = b.max.z - b.min.z; H = b.max.y; const w = model.wheels.find(w => w.center[0] > 0 && w.center[2] > 0)?.center; // every full view pivots on the car's centre
    views = { hero: { az: 38, pol: 82, d: L * 1.98, at: [0, H * .38, 0] }, front: { az: 4, pol: 80, d: L * 1.72, at: [0, H * .4, 0] }, side: { az: 90, pol: 85, d: L * 2.28, at: [0, H * .4, 0] }, rear: { az: 150, pol: 82, d: L * 1.9, at: [0, H * .42, 0] }, get top() { return { az: camera.aspect < 1 ? 14 : 72, pol: 30, d: L * 2.35, at: [0, 0, 0] }; }, nose: { az: 26, pol: 78, d: L * 1.02, at: [.2, H * .34, L * .36], free: 1 }, ...(w && { wheel: { az: 66, pol: 84, d: L * .82, at: [w[0], w[1], w[2]], free: 1 } }), tail: { az: 158, pol: 83, d: L, at: [.05, H * .5, -L * .36], free: 1 } }; api.views = views; }

  // --- ground and place
  const span = SPAN, FN = FLOOR, floorMap = new THREE.DataTexture(new Uint8Array(FN * FN * 2).fill(255), FN, FN, THREE.RGFormat, THREE.UnsignedByteType); floorMap.minFilter = floorMap.magFilter = THREE.LinearFilter; floorMap.needsUpdate = true;
  const refl = reflector({ resolutionScale: opts.reflect ?? .5, bounces: false }); refl.target.rotateX(-Math.PI / 2); refl.target.position.y = 0; scene.add(refl.target);
  const loader = new THREE.TextureLoader(), grain = loader.load(asset(assets + 'grain.webp')); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.anisotropy = 8;
  const sun = new THREE.DirectionalLight('#fff', 0); sun.castShadow = true; Object.assign(sun.shadow, { bias: -.0004, normalBias: .012, radius: 3 }); sun.shadow.mapSize.set(opts.shadow || 4096, opts.shadow || 4096);
  Object.assign(sun.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: .5, far: 30 }); scene.add(sun, sun.target); const stillSun = sun.clone(); still.add(stillSun, stillSun.target);
  const U = { gloss: uniform(.2), wet: uniform(0), ao: uniform(1), share: uniform(0), h: uniform(1.7), r: uniform(20), turn: uniform(0), gain: uniform(1), near: uniform(new THREE.Color()), horizon: uniform(new THREE.Color()), mid: uniform(new THREE.Color()), top: uniform(new THREE.Color()) };
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); blank.needsUpdate = true; const pano = texture(blank);
  const P = positionWorld, rad = P.xz.length(), fuv = P.xz.div(span).add(.5), inside = smoothstep(span * .5, span * .4, rad), fm0 = texture(floorMap, fuv), vis = mix(float(1), mix(fm0.r, fm0.g, float(0)), inside);
  const cosv = normalize(cameraPosition.sub(P)).y.clamp(0, 1), fres = cosv.oneMinus().pow(4).mul(.9).add(.08);
  // soft reflection: rotated disc of taps, each clamped so a bare lamp cannot sparkle
  const taps = opts.taps || 24, blur = a => { const rot = interleavedGradientNoise(screenCoordinate.xy).mul(6.2832), c = rot.cos(), n = rot.sin(); let sum = vec3(0);
    for (let i = 0; i < taps; i++) { const r = Math.sqrt((i + .5) / taps), t = i * 2.39996, x = r * Math.cos(t), y = r * Math.sin(t) * 1.7; sum = sum.add(refl.sample(refl.uvNode.add(vec2(c.mul(x).sub(n.mul(y)), n.mul(x).add(c.mul(y))).mul(a))).rgb.min(1.6)); } return sum.div(taps); };
  // cove
  const coveSky = Y => mix(mix(U.horizon, U.mid, smoothstep(.02, .22, Y)), U.top, smoothstep(.16, .62, Y));
  const coveFloor = new THREE.MeshBasicNodeMaterial(); { const speck = texture(grain, P.xz.mul(.55)).r.sub(.5).mul(.10).mul(smoothstep(9, 2, rad)).add(1);
    const lit = mix(U.near, U.horizon, smoothstep(2.5, 15, rad)).mul(speck), sh = smoothstep(.0, .97, vis).pow(U.ao); coveFloor.colorNode = mix(lit.mul(mix(vec3(.018, .016, .024), vec3(1), sh)), blur(float(.02)), fres.mul(U.gloss).mul(smoothstep(11, 3, rad))); }
  const coveDome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }); coveDome.colorNode = coveSky(normalize(P.sub(vec3(0, 0, 0))).y);
  // real place: the panorama projected on flat ground and a surrounding dome, so the car stands in it
  const look = q => { const d = normalize(q.sub(vec3(0, U.h.add(0), 0))), t = equirectUV(d); return pano.sample(vec2(t.x.sub(U.turn), t.y)).level(0).rgb.pow(2.2).mul(3).mul(U.gain); };
  const placeFloor = new THREE.MeshBasicNodeMaterial(); { const near = smoothstep(14, 3, rad), g1 = texture(grain, P.xz.mul(.5)).r, g2 = mx_fractal_noise_float(vec3(P.x.mul(.55), P.z.mul(.55), 3.7), 3), tooth = g1.sub(.5).mul(.85).mul(near).add(1);
    const pool = smoothstep(.02, .22, g2).mul(U.wet).mul(smoothstep(13, 6, rad)), shade = mix(smoothstep(.0, .97, vis).pow(U.ao), float(1), U.share.mul(.55));
    const dry = look(P).mul(tooth).mul(mix(float(1), float(.55), pool)).mul(shade); placeFloor.colorNode = mix(dry, blur(mix(float(.03), float(.007), pool)), fres.mul(U.gloss).mul(pool.mul(1.6).add(.35)).clamp(0, .92)); }
  const placeDome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }); placeDome.colorNode = look(P);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 128).rotateX(-Math.PI / 2), coveFloor); floor.position.y = 0 - .001; scene.add(floor);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(9, 48).rotateX(-Math.PI / 2), new THREE.ShadowNodeMaterial({ transparent: true, depthWrite: false })); shade.position.y = 0 + .0015; shade.receiveShadow = true; scene.add(shade);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), coveDome); dome.position.y = 0; dome.renderOrder = -1; dome.frustumCulled = false; scene.add(dome);

  // --- path tracer
  let pt = null, ptReady = null, ptOn = opts.still !== false && gpu, dirty = 0, last = performance.now(), motion = performance.now(), hold = false, moving = true, busy = false; const FLAG = { env: 1, mat: 2, pose: 4, cam: 8, vis: 16 };
  const room = gpu ? renderer.backend.device.limits.maxStorageBufferBindingSize : 0; let told = false;
  async function startPT() { if (pt || !gpu) return ptReady; pt = new WebGPUPathTracer(renderer);
    Object.assign(pt, { dynamicLowRes: false, minSamples: 6, fadeDuration: 700, maxBounces: 8, maxSamples: opts.samples || 64, adaptiveFrameBudget: false, frameBudget: 6e5, clampIndirect: 6, filterGlossyFactor: .6, renderScale: opts.stillScale || 1 });
    const draw = pt._drawOutput.bind(pt); pt._drawOutput = o => { const f = pt._fadeState; pt._fadeState = Math.min(f, .9995); draw(o); pt._fadeState = f; }; // keep the live frame underneath
    if (opts.denoise) { const dn = new OIDNDenoiser({ initUNetFromURL: opts.denoise.init, auxWeightsUrl: opts.denoise.weights }); dn.addEventListener('error', e => console.warn('denoise', e.error)); pt.setDenoiser(dn); }
    pt.addEventListener('progress', e => { if (!moving) emit({ stage: e.stage, p: e.progress }); }); pt.addEventListener('complete', () => emit({ stage: 'done' })); sync(); dirty = 0; ptReady = pt.setScene(still, camera); return ptReady; }
  const rigs = {}; let rigName = '';
  async function setRig(n) { if (!RIGS[n]) n = 'studio'; const R = RIGS[rigName = n]; let L = rigs[n];
    if (!L) { emit({ stage: 'scene' }); if (R.hdri) { const [e, t] = await Promise.all([loadEnv(R, assets), loader.loadAsync(asset(`${assets}${R.hdri}_${opts.pano || '8k'}.webp`))]); t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; L = { ...e, pano: t }; } else if (R.bytes) L = { env: ownEnv(R.bytes) }; else L = { env: makeEnv(R) }; rigs[n] = L; if (rigName !== n) return; }
    scene.environment = still.environment = L.env; still.background = null; renderer.toneMappingExposure = R.exposure; U.gloss.value = R.refl; U.ao.value = R.ao; U.wet.value = R.wet || 0;
    if (R.cove) { for (const k of ['near', 'horizon', 'mid', 'top']) U[k].value.set(R.cove[k]); } else { pano.value = L.pano; U.h.value = R.h; U.turn.value = R.turn / 360; U.gain.value = R.gain; }
    const size = R.r || 30; floor.scale.setScalar(size); dome.scale.setScalar(size); floor.material = R.cove ? coveFloor : placeFloor; dome.material = R.cove ? coveDome : placeDome;
    const S = L.sun; shade.visible = !!S; if (S) shade.material.opacity = S.share * .97; U.share.value = S ? S.share : 0; for (const l of [sun, stillSun]) { l.visible = !!S || l === sun; l.intensity = 0; if (S) { const m = Math.max(...S.E); l.color.setRGB(S.E[0] / m, S.E[1] / m, S.E[2] / m); l.intensity = m; l.position.copy(S.dir).multiplyScalar(14); } }
    stillFloor.material.color.set(R.stillFloor); touch('env'); }
  function touch(w) { motion = performance.now(); dirty |= FLAG[w] || 0; if (w === 'mat' || w === 'vis') for (const o of parts) { prep(o.material); o.castShadow = !o.material.transparent; } }

  // --- camera
  let api = {}, fly = null, turning = false, angle = 0, speed = 0, speedTo = 0, clip = null; const V3 = THREE.Vector3;
  function goto(v, ms = 1100) { if (typeof v === 'string') v = views[v]; if (!v) return; if (v.cam) { const P = new V3(...v.cam.pos); model.root.getObjectByName('Fit').localToWorld(P); v = { at: [0, H * .4, 0], P }; }
    const asp = camera.aspect, fit = v.free || v.P ? 1 : Math.max(1, (asp < 1 ? .54 : 1.5) / asp), T = new V3(...v.at), P = v.P || new V3().setFromSpherical(new THREE.Spherical(v.d * fit, v.pol * Math.PI / 180, v.az * Math.PI / 180)).add(T); P.y = Math.max(.12, P.y); if (!v.free) T.y -= (opts.lift?.() || 0) * fit;
    const d = P.distanceTo(T); orbit.maxDistance = Math.min(13.5, Math.max(d * 1.4, L * 2.4)); orbit.minDistance = Math.min(1.2, d * .5); if (!ms) { camera.position.copy(P); orbit.target.copy(T); fly = null; orbit.update(); touch('cam'); return; }
    const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(orbit.target)), s1 = new THREE.Spherical().setFromVector3(P.clone().sub(T)); let da = s1.theta - s0.theta; da = Math.atan2(Math.sin(da), Math.cos(da)); fly = { t: 0, ms, s0, s1, da, a: orbit.target.clone(), b: T }; }
  orbit.addEventListener('start', () => { fly = null; });
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 50 : 22; camera.updateProjectionMatrix(); touch('cam'); } new ResizeObserver(resize).observe(canvas); resize();
  function play(c) { if (!c) return; const same = clip?.c === c; clip = same ? { ...clip, dir: -clip.dir, idle: 0 } : { c, t: 0, dir: 1 }; } // plays, then plays back
  function pose(c, t) { for (const k of c.tracks) { const o = model.node.get(k.n); if (!o) continue; const n = k.prop === 'quaternion' ? 4 : 3, T = k.times; let i = 0; while (i < T.length - 2 && T[i + 1] < t) i++; const f = Math.min(1, Math.max(0, (t - T[i]) / (T[i + 1] - T[i] || 1))), a = k.values.slice(i * n, i * n + n), b = k.values.slice(i * n + n, i * n + 2 * n); if (n === 4) o.quaternion.fromArray(a).slerp(new THREE.Quaternion().fromArray(b.length ? b : a), f); else o[k.prop].set(...a.map((v, j) => v + ((b[j] ?? v) - v) * f)); } touch('pose'); }
  // Work per frame follows measured GPU time, not frame rate, so a slow display never starves the still.
  let timing = false; const tune = () => { if (api.lock) { pt.frameBudget = api.lock; return; } if (pt.compiling || timing) return; timing = true; const t = performance.now(); renderer.backend.device.queue.onSubmittedWorkDone().then(() => { const ms = performance.now() - t; timing = false; pt.frameBudget = Math.round(Math.min(opts.maxBudget || 6e6, Math.max(3e5, pt.frameBudget * (ms < 24 ? 1.2 : ms > 42 ? .8 : 1)))); }); };

  const pv = new THREE.Matrix4(), pp = new THREE.Matrix4(), same = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-5);
  function frame(now) { const dt = Math.min(120, now - last); last = now; if (busy) return;
    if (fly) { fly.t = Math.min(1, fly.t + dt / fly.ms); const k = 1 - (1 - fly.t) ** 3, s = new THREE.Spherical(fly.s0.radius + (fly.s1.radius - fly.s0.radius) * k, fly.s0.phi + (fly.s1.phi - fly.s0.phi) * k, fly.s0.theta + fly.da * k); orbit.target.lerpVectors(fly.a, fly.b, k); camera.position.setFromSpherical(s).add(orbit.target); if (fly.t >= 1) fly = null; }
    sw?.tick(dt); if (clip && !clip.idle) { clip.t = Math.min(clip.c.duration, Math.max(0, clip.t + clip.dir * dt / 1000)); pose(clip.c, clip.t); if (clip.t <= 0 && clip.dir < 0) clip = null; else if (clip.t >= clip.c.duration && clip.dir > 0) clip.idle = 1; }
    speed += (speedTo - speed) * Math.min(1, dt / 700); if (speed > .02 && spin) { spin(angle = (angle + speed * dt / 1000) % (Math.PI * 200)); touch('pose'); } orbit.autoRotate = turning && !fly; orbit.update(dt / 1000);
    camera.updateMatrixWorld(); if (!same(camera.matrixWorld, pv) || !same(camera.projectionMatrix, pp)) { pv.copy(camera.matrixWorld); pp.copy(camera.projectionMatrix); touch('cam'); }
    const idle = model && now - motion > 350; if (moving !== !idle) { moving = !idle; emit({ stage: moving ? 'live' : ptOn && !hold ? 'settle' : 'live' }); }
    renderer.render(scene, camera); if (!(idle && ptOn && !hold)) return; if (model.tris * 52 > room) { if (!told) { told = true; emit({ stage: 'toobig' }); } return; } if (!pt) { startPT(); return; }
    if (dirty) { sync(); if (dirty & 16) { ptReady = pt.setScene(still, camera); dirty = 0; } else { if (dirty & 4) pt.updateTransforms(); if (dirty & 1) { pt.updateEnvironment(); pt.updateLights(); } if (dirty & 3) pt.updateMaterials(); pt.updateCamera(); dirty = 0; } } pt.renderSample(); tune(); }
  const ray = new THREE.Raycaster(); function pick(x, y) { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), camera); return ray.intersectObjects(parts.filter(shown), false)[0]?.object || null; }
  Object.defineProperties(api, Object.getOwnPropertyDescriptors({ renderer, scene, camera, orbit, gpu, RIGS, goto, touch, setRig, setModel, reset, light, play, pick, ownLight(l) { delete rigs.own; if (l) RIGS.own = { ...RIGS.studio, name: 'Light from the model', bytes: l.bytes, panels: [] }; else delete RIGS.own; }, get rig() { return rigName; }, get model() { return model; }, get switches() { return sw; }, get pt() { return pt; }, get turning() { return turning; }, get spinning() { return speedTo > 0; }, get canSpin() { return !!spin; }, get playing() { return clip && clip.dir > 0 ? clip.c : null; },
    turntable(v) { turning = v; if (v) goto('hero', 700); }, spin(v) { speedTo = v ? 14 : 0; }, hold(v) { hold = v; }, setStill(v) { ptOn = v && gpu; motion = performance.now(); }, get still() { return ptOn; }, busy(v) { busy = v; }, frame, start() { renderer.setAnimationLoop(frame); }, stop() { renderer.setAnimationLoop(null); }, views }));
  await setRig(opts.rig || 'studio'); if (opts.model) setModel(opts.model); return api;
}
