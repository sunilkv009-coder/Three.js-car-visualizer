// Lighting rigs. One HDR map per rig lights BOTH the real-time view and the path tracer.
import * as THREE from 'three/webgpu';
import { fetchBin } from './files.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
const W = 2048, H = 1024, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// panels: plane axis, distance, centre + half size on the other two axes, soft edge, colour, power
export const RIGS = {
  // White infinity cove: one huge feathered overhead light, matte floor, backdrop falling to grey overhead.
  studio: { name: 'White studio', cove: { near: '#cbc7cc', horizon: '#eceaf1', mid: '#bdbcc6', top: '#6f717c' }, refl: .2, ao: 1.7, exposure: 1.05, stillFloor: '#cfccd0',
    sky: [.10, .105, .12], horizon: [.72, .71, .76], ground: [.66, .64, .665],
    panels: [
      { ax: 1, d: 3.6, c: [0, 0], h: [1.25, 3.6], e: .7, col: [1, .99, 1], p: 6.5 },
      { ax: 0, d: 6, c: [2.4, .3], h: [.9, 4.2], e: .5, col: [.97, .98, 1], p: 1.6 },
      { ax: 0, d: -6, c: [2.4, -.3], h: [.9, 4.2], e: .5, col: [1, .98, .97], p: 1.6 },
      { ax: 1, d: 3.6, c: [3.3, 0], h: [.14, 5], e: .04, col: [1, 1, 1], p: 16 },
      { ax: 1, d: 3.6, c: [-3.3, 0], h: [.14, 5], e: .04, col: [1, 1, 1], p: 16 },
    ] },
  // Dark photo studio for light paints: a big soft box overhead, long thin strips along the sides and black gaps between them, so white bodywork shows its shape.
  dark: { name: 'Dark studio', night: 1, light: 1, cove: { near: '#6a6967', horizon: '#4a4a4b', mid: '#343436', top: '#161617' }, refl: .26, ao: 1.4, exposure: .92, stillFloor: '#3a3b40',
    sky: [.035, .037, .042], horizon: [.13, .135, .15], ground: [.085, .087, .095],
    panels: [
      { ax: 1, d: 3.4, c: [.25, .2], h: [1.0, 3.1], e: .16, col: [1, .99, .97], p: 9 },
      { ax: 0, d: 5.5, c: [1.55, .2], h: [.24, 4.6], e: .06, col: [.96, .98, 1], p: 11 },
      { ax: 0, d: -5.5, c: [1.9, -.4], h: [.5, 3.6], e: .3, col: [1, .97, .93], p: 2.6 },
      { ax: 2, d: 7, c: [0, 1.5], h: [2.6, .5], e: .35, col: [1, 1, 1], p: 2.2 },
      { ax: 2, d: -7, c: [0, 1.9], h: [2.6, .35], e: .3, col: [.95, .97, 1], p: 2.6 },
    ] },
  // Real places. h: height the panorama was shot from, r: size of the flat ground, turn: degrees, sun: clip level above which light becomes a real sun
  rooftop: { name: 'Rooftop dusk', hdri: 'rooftop_night', h: 1.75, r: 24, turn: 250, gain: 1.25, refl: .62, wet: .8, ao: 1.7, exposure: 1.15, stillFloor: '#6b6157', dark: 1 },
  desert: { name: 'Desert road', hdri: 'goegap_road', h: 1.6, r: 26, turn: 240, gain: 1, refl: .06, wet: 0, ao: 1.5, exposure: 1.25, sun: 30, stillFloor: '#7d7061' },
  workshop: { name: 'Workshop', hdri: 'autoshop_01', h: 1.7, r: 15, turn: 60, gain: 1.05, refl: .4, wet: .25, ao: 1.7, exposure: 1.05, stillFloor: '#7f8078' },
};
// The model's own lighting picture. Its strength is unknown, so it is brought to the same overall brightness as the built-in studio.
export function ownEnv(bytes) { const { width: w, height: h, data: s } = new HDRLoader().setDataType(THREE.FloatType).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); let sum = 0, all = 0; for (let y = 0; y < h; y++) { const k = Math.cos((.5 - (y + .5) / h) * Math.PI); for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; sum += Math.min(40, (s[i] + s[i + 1] + s[i + 2]) / 3) * k; all += k; } } const g = .75 / Math.max(1e-4, sum / all), d = new Float32Array(s.length); for (let i = 0; i < s.length; i++) d[i] = i % 4 === 3 ? 1 : Math.min(200, s[i] * g);
  const e = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); e.flipY = true; e.mapping = THREE.EquirectangularReflectionMapping; e.colorSpace = THREE.LinearSRGBColorSpace; e.minFilter = e.magFilter = THREE.LinearFilter; e.wrapS = THREE.RepeatWrapping; e.needsUpdate = true; return e; }
export function makeEnv(rig) {
  const data = new Float32Array(W * H * 4), d = [0, 0, 0];
  for (let y = 0; y < H; y++) { const th = ((y + .5) / H - .5) * Math.PI, cy = Math.cos(th); d[1] = Math.sin(th);
    for (let x = 0; x < W; x++) { const ph = ((x + .5) / W - .5) * 2 * Math.PI; d[0] = Math.cos(ph) * cy; d[2] = Math.sin(ph) * cy;
      const up = ss(0, .55, d[1]), dn = ss(0, -.12, d[1]); let r = 0, g = 0, b = 0;
      const mix = i => { const s = rig.horizon[i] + (rig.sky[i] - rig.horizon[i]) * up; return s + (rig.ground[i] - s) * dn; };
      r = mix(0); g = mix(1); b = mix(2);
      for (const p of rig.panels) { const t = p.d / d[p.ax]; if (!(t > 0) || t > 60) continue; const o = [0, 1, 2].filter(a => a !== p.ax);
        const u = Math.abs(d[o[0]] * t - p.c[0]) , v = Math.abs(d[o[1]] * t - p.c[1]); if (u > p.h[0] + p.e || v > p.h[1] + p.e) continue;
        const k = (1 - ss(p.h[0] - p.e, p.h[0] + p.e, u)) * (1 - ss(p.h[1] - p.e, p.h[1] + p.e, v)) * p.p; r += k * p.col[0]; g += k * p.col[1]; b += k * p.col[2]; }
      const i = (y * W + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 1; } }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

// Load a captured panorama for lighting; split out the sun so it can cast a sharp shadow.
export async function loadEnv(rig, base = 'scenes/') {
  const { width: w, height: h, data: src } = new HDRLoader().setDataType(THREE.FloatType).parse(await fetchBin(base + rig.hdri + '.bin')), d = new Float32Array(src.length), n = Math.round(rig.turn / 360 * w), clip = rig.sun || 1e9;
  const E = [0, 0, 0], dir = new THREE.Vector3();
  for (let y = 0; y < h; y++) { const v = 1 - (y + .5) / h, th = (v - .5) * Math.PI, dw = Math.cos(th) * (Math.PI / h) * (2 * Math.PI / w);
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, X = (x + n) % w, o = (y * w + X) * 4, m = Math.max(src[i], src[i + 1], src[i + 2]), k = m > clip ? clip / m : 1;
      for (let c = 0; c < 3; c++) d[o + c] = src[i + c] * k * rig.gain; d[o + 3] = 1;
      if (k < 1) { const ph = ((X + .5) / w - .5) * 2 * Math.PI, L = (1 - k) * dw * rig.gain; for (let c = 0; c < 3; c++) E[c] += src[i + c] * L; dir.addScaledVector(new THREE.Vector3(Math.cos(ph) * Math.cos(th), Math.sin(th), Math.sin(ph) * Math.cos(th)), m * L); } } }
  const e = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); e.flipY = true; e.mapping = THREE.EquirectangularReflectionMapping; e.colorSpace = THREE.LinearSRGBColorSpace; e.minFilter = e.magFilter = THREE.LinearFilter; e.wrapS = THREE.RepeatWrapping; e.needsUpdate = true;
  let up = 0; for (let y = 0; y < h / 2; y++) { const th = (.5 - (y + .5) / h) * Math.PI, k = Math.cos(th) * Math.sin(th) * (Math.PI / h) * (2 * Math.PI / w); for (let x = 0; x < w; x++) up += d[(y * w + x) * 4 + 1] * k; }
  if (E[1] > .05) { dir.normalize(); const direct = E[1] * dir.y; return { env: e, sun: { dir, E, share: direct / (direct + up) } }; } return { env: e }; }
