import { weld } from './weld.js';
import { describeUSD } from '../report.js';
// USD / USDA / USDC / USDZ import with live variants.
// Variants are resolved here, before three.js sees the stage: every option is composed, compared with the default,
// and the differences become switch actions. That works however the exporter wrote them: visibility, material binding,
// transform, changed material values, swapped geometry, or a package choosing options in other sets.
import * as THREE from 'three';
import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { parseLayer } from './usdparse.js';
import { USDComposer } from 'three/addons/loaders/usd/USDComposer.js';

const PRIM = 6, isUsd = n => /\.usd[ac]?$/i.test(n);
const clean = p => String(p).replace(/[<>]/g, '');
const norm = p => { const o = []; for (const s of p.replace(/\\/g, '/').split('/')) if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); return o.join('/'); };
const XF = /^xformOp|^!invert!/, GEO = /^(points|faceVertexIndices|faceVertexCounts|normals|primvars:.*)$/;

class Layer {
  constructor(name, specs) { this.name = name; this.dir = name.includes('/') ? name.replace(/\/[^/]*$/, '') : ''; this.s = specs; this.kids = new Map(); this.props = new Map();
    for (const p in specs) { const sp = specs[p]; if (p === '/') continue; const dot = sp.specType === PRIM ? -1 : p.indexOf('.', p.lastIndexOf('/{') > p.lastIndexOf('}/') ? p.lastIndexOf('}') : p.lastIndexOf('/'));
      if (sp.specType === PRIM && !p.endsWith('}')) { const i = p.lastIndexOf('/'), par = i ? p.slice(0, i) : '/'; (this.kids.get(par) || this.kids.set(par, []).get(par)).push(p.slice(i + 1)); }
      else if (dot > 0) { const o = p.slice(0, dot); (this.props.get(o) || this.props.set(o, []).get(o)).push(p.slice(dot + 1)); } } }
  writes(prefix) { if (!this.vars) { this.vars = new Map(); for (const p in this.s) if (p.includes('}') && this.s[p].specType === PRIM) for (let i = p.indexOf('}'); i > 0; i = p.indexOf('}', i + 1)) { const k = p.slice(0, i + 1); (this.vars.get(k) || this.vars.set(k, []).get(k)).push(p); } } return this.vars.get(prefix) || []; }
}
const refsOf = f => { const out = []; for (const k of ['references', 'payload', 'inherits', 'inheritPaths', 'specializes']) for (const r of [].concat(f[k] ?? [])) { if (!r) continue;
  if (typeof r === 'string') { let hit = false; for (const m of r.matchAll(/@([^@]*)@(?:<([^>]+)>)?/g)) { out.push({ file: m[1], prim: m[2] }); hit = true; } if (!hit) for (const m of r.matchAll(/<?(\/[^>,\]\s]+)>?/g)) out.push({ prim: m[1] }); }
  else out.push({ file: r.assetPath, prim: r.primPath || r.path }); } return out; };

export class Stage {
  constructor(files, rootName) { this.files = files; this.cache = new Map(); this.root = this.layer(rootName); this.meta = this.root.s['/']?.fields || {}; this.missing = new Set(); }
  layer(n) { if (this.cache.has(n)) return this.cache.get(n); const u = this.files[n]; const L = u ? new Layer(n, parseLayer(u).specsByPath) : null; this.cache.set(n, L); if (L) this.files[n] = new Uint8Array(0); /* read: let go of the raw file */ return L; }
  find(from, ref) { const p = norm((from.dir ? from.dir + '/' : '') + ref), base = ref.split(/[\\/]/).pop(); if (this.files[p]) return this.layer(p); const k = Object.keys(this.files).find(n => n.split('/').pop() === base); if (k) return this.layer(k); this.missing.add(base); return null; }
  stack(L) { const out = [L]; for (const s of [].concat(L.s['/']?.fields?.subLayers ?? [])) { const m = String(s.assetPath || s).replace(/@/g, ''); const S = this.find(L, m); if (S) out.push(...this.stack(S)); } return out; }
  // Compose the stage for a set of choices. Returns flat specs without references or variants, plus every set met.
  flatten(choice = {}, only) { /* only: limits the work to the paths one switch can change */ const out = {}, sets = new Map(), picks = [], top = this.stack(this.root); out['/'] = { specType: 7, fields: { ...this.meta } };
    const visit = (sites, path) => { // sites: strongest first
      const seen = new Set(), all = []; let queue = sites.slice(); const chosen = {};
      const selOf = name => { for (const s of all.concat(queue)) { const v = s.L.s[s.p]?.fields?.variantSelection?.[name]; if (v) return v; } };
      while (queue.length) { const s = queue.shift(), id = s.L.name + '|' + s.p; if (seen.has(id)) continue; seen.add(id); all.push(s); const f = s.L.s[s.p]?.fields; if (!f) continue; const add = [];
        for (const name of f.variantSetChildren || f.variantSetNames || []) { const opts = this.options(s, name); if (!opts.length) continue; const key = path + '|' + name, v = [choice[key], chosen[name], selOf(name), opts[0]].find(x => x && opts.includes(x)); chosen[name] = v;
          const e = sets.get(key) || sets.set(key, { key, path, name, options: [], sites: [], current: v }).get(key); e.sites.push(s); for (const o of opts) if (!e.options.includes(o)) e.options.push(o); add.push({ ...s, p: s.p + '/{' + name + '=' + v + '}' }); }
        for (const r of refsOf(f)) { const L = r.file ? this.find(s.L, r.file) : s.L; if (!L) continue; const p = r.prim || '/' + (L.s['/']?.fields?.defaultPrim || L.kids.get('/')?.[0] || ''); add.push({ L, p, from: p, to: path }); }
        queue = add.filter(a => a.p.endsWith('}')).concat(queue, add.filter(a => !a.p.endsWith('}'))); }
      const fields = {}, props = {}; for (const s of all) { const f = s.L.s[s.p]?.fields; if (f) for (const k in f) if (!(k in fields)) fields[k] = f[k]; const remap = q => { q = clean(q).replace(/\/\{[^}]*\}/g, '').replace(/\{[^}]*\}/g, ''); return s.from && (q === s.from || q.startsWith(s.from + '/') || q.startsWith(s.from + '.')) ? s.to + q.slice(s.from.length) : q; };
        for (const n of s.L.props.get(s.p) || []) { const name = n.replace(/^rel /, ''), sp = s.L.s[s.p + '.' + n]; if (!sp || (name in props && !this.empty(props[name]))) continue; const g = { ...sp.fields }; for (const k of ['targetPaths', 'connectionPaths']) if (g[k]) g[k] = [].concat(g[k]).map(remap); if (g.assetBase === undefined) g.assetBase = s.L.dir; props[name] = { specType: sp.specType, fields: g }; } }
      if (fields.active === false) return; for (const s of all) { const sel = s.p.includes('}') && s.L.s[s.p]?.fields?.variantSelection; if (sel) picks.push({ path, sel, via: s.p }); }
      for (const k of ['variantSetChildren', 'variantSetNames', 'variantSelection', 'references', 'payload', 'inherits', 'inheritPaths', 'specializes']) delete fields[k];
      out[path] = { specType: PRIM, fields }; for (const n in props) out[path + '.' + n] = props[n];
      const kids = []; for (const s of all) for (const n of s.L.kids.get(s.p) || []) if (!kids.includes(n)) kids.push(n); for (const n of kids) if (!only || only((path === '/' ? '' : path) + '/' + n)) visit(all.filter(s => s.L.s[s.p + '/' + n]).map(s => ({ ...s, p: s.p + '/' + n })), (path === '/' ? '' : path) + '/' + n); };
    const roots = []; for (const L of top) for (const n of L.kids.get('/') || []) if (!roots.includes(n)) roots.push(n); for (const n of roots) visit(top.filter(L => L.s['/' + n]).map(L => ({ L, p: '/' + n })), '/' + n);
    return { out, sets, picks }; }
  // The part of the stage that a set can touch, whichever option is chosen.
  reach(set) { const near = new Set(), deep = []; for (const o of set.options) for (const { L, p } of set.sites) for (const k of L.writes(p + '/{' + set.name + '=' + o + '}')) { const path = set.path + k.slice(p.length).replace(/\/\{[^}]*\}/g, ''); near.add(path); if (refsOf(L.s[k].fields || {}).length || L.s[k].fields?.active !== undefined) deep.push(path + '/'); } for (const q of [...near, set.path]) for (let i = q.lastIndexOf('/'), u = q; i >= 0; i = u.lastIndexOf('/')) { near.add(u); u = u.slice(0, i); if (!u || near.has(u) && u !== set.path) break; } return q => near.has(q) || deep.some(d => q.startsWith(d)); }
  empty(p) { const f = p.fields; return f.default === undefined && !f.timeSamples && !f.targetPaths?.length && !f.connectionPaths?.length; }
  options(s, name) { const f = s.L.s[s.p + '/{' + name + '=}']?.fields?.variantChildren; if (f?.length) return f; const pre = s.p + '/{' + name + '=', o = []; for (const k in s.L.s) if (k.startsWith(pre)) { const v = k.slice(pre.length, k.indexOf('}', pre.length)); if (v && !o.includes(v)) o.push(v); } return o; }
}

const same = (a, b) => { if (a === b) return true; if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false; if (a.length !== undefined) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !same(a[i], b[i])) return false; return true; } const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => same(a[x], b[x])); };
const equal = (a, b) => { if (!a || !b) return !a && !b; const f = a.fields, g = b.fields; return same(f.default, g.default) && same(f.targetPaths, g.targetPaths) && same(f.connectionPaths, g.connectionPaths) && !!f.timeSamples === !!g.timeSamples; };
const tree = new WeakMap(), up = p => { const n = p.lastIndexOf('/'), d = p.indexOf('.', n); return d > 0 ? p.slice(0, d) : p.slice(0, n); };
const kidsOf = (out, p) => { let t = tree.get(out); if (!t) { t = new Map(); for (const k in out) { const u = up(k); (t.get(u) || t.set(u, []).get(u)).push(k); } tree.set(out, t); } const l = [], go = q => { if (out[q]) l.push(q); for (const k of t.get(q) || []) out[k].specType === PRIM ? go(k) : l.push(k); }; go(p); return l; };

class Composer extends USDComposer { // variant-free input, so materials can be shared by path
  constructor(...a) { super(...a); this.lib = new Map(); }
  mat(p) { p = clean(p); if (!this.lib.has(p)) { const m = super._buildMaterialForPath(p); m.name = p.split('/').pop(); m.userData.usd = p; this.lib.set(p, m); } return this.lib.get(p); }
  _buildGeometry(...a) { return weld(super._buildGeometry(...a)); } _buildGeometryWithSubsets(...a) { return weld(super._buildGeometryWithSubsets(...a)); }
  _buildMaterialForPath(p) { return p ? this.mat(p) : new THREE.MeshPhysicalMaterial({ name: 'Unassigned' }); }
  _buildMaterial(mesh, f) { const p = this._getMaterialPath(mesh, f); return p ? this.mat(p) : new THREE.MeshPhysicalMaterial({ name: 'Unassigned' }); }
  _applyDisplayPrimvars(m, ...r) { if (!Array.isArray(m) && !m.userData.usd) super._applyDisplayPrimvars(m, ...r); }
  _applyMaterial(m, p) { super._applyMaterial(m, p); for (const q of this.shadersByMaterialPath.get(p) || []) { const a = this._getAttributes(q), id = a['info:id'] || ''; if (/standard_surface|open_pbr/.test(id)) this.mtlx(m, q, a, /open_pbr/.test(id)); } }
  mtlx(m, q, a, pbr) { // MaterialX standard_surface and OpenPBR
    const g = (...n) => { for (const k of n) if (a['inputs:' + k] !== undefined) return a['inputs:' + k]; }, tex = (n, srgb) => { const c = this.specsByPath[q + '.inputs:' + n]?.fields?.connectionPaths?.[0]; const t = c && this.image(clean(c)); if (t) t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
    const col = (c, v, k = 1) => v && c.setRGB(v[0] * k, v[1] * k, v[2] * k, THREE.LinearSRGBColorSpace), w = g('base', 'base_weight') ?? 1; let t;
    if (t = tex('base_color', 1)) { m.map = t; m.color.setScalar(w); } else col(m.color, g('base_color') || [.8, .8, .8], w); m.metalness = g('metalness', 'base_metalness') ?? 0; m.roughness = g('specular_roughness') ?? (pbr ? .3 : .2); if (t = tex('specular_roughness')) { m.roughnessMap = t; m.roughness = 1; }
    m.clearcoat = g('coat', 'coat_weight') ?? 0; m.clearcoatRoughness = g('coat_roughness') ?? (pbr ? 0 : .1); m.transmission = g('transmission', 'transmission_weight') ?? 0; m.ior = g('specular_IOR', 'specular_ior') ?? 1.5; const e = g('emission', 'emission_luminance') ?? 0; if (e) { col(m.emissive, g('emission_color') || [1, 1, 1]); m.emissiveIntensity = pbr ? e / 1000 : e; }
    const o = g('opacity', 'geometry_opacity'); if (o !== undefined) { m.opacity = [].concat(o)[0]; m.transparent = m.opacity < 1; } if (t = tex(pbr ? 'geometry_normal' : 'normal')) m.normalMap = t; m.sheen = g('sheen', 'fuzz_weight') ?? 0; m.anisotropy = g('specular_anisotropy', 'specular_roughness_anisotropy') ?? 0; }
  image(conn, d = 0) { if (d > 6) return null; const p = conn.replace(/\.[^./]*$/, ''), a = this._getAttributes(p); if (a['inputs:file']) return this._loadTextureFromPath(String(a['inputs:file'].path ?? a['inputs:file'])); for (const [n, s] of this.attributesByPrimPath.get(p) || []) if (s.fields.connectionPaths?.length) { const t = this.image(clean(s.fields.connectionPaths[0]), d + 1); if (t) return t; } return null; }
}

export async function importUSD(files, name, progress = () => {}, log = {}) {
  if (/\.usdz$/i.test(name)) { const z = unzipSync(files[name]), first = Object.keys(z).find(isUsd); files = { ...files, ...z }; name = first; }
  const st = new Stage(files, name), base = st.flatten(); try { progress('Writing the log'); log.file = describeUSD(st, base, files); } catch (e) { log.file = null; log.logError = String(e.stack || e); } const union = { ...base.out }, found = [], done = new Set(), queue = [...base.sets.values()].map(s => ({ s, ctx: {} })); let n = 0;
  const over = (small, only) => k => { const n = k.lastIndexOf('/'), d = k.indexOf('.', n); return only(d > 0 ? k.slice(0, d) : k) ? small[k] : union[k]; };
  while (queue.length) { const { s, ctx } = queue.shift(); if (done.has(s.key)) continue; done.add(s.key); const set = { path: s.path, name: s.name, need: ctx, current: s.options.indexOf(s.current), options: [], touched: new Map() }; found.push(set); // touched: path -> kinds
    const only = st.reach(s), cur = s.options.includes(s.current) ? s.current : s.options[0]; for (const o of s.options) { progress(`Reading variant ${s.name}: ${o}`, n++); if (n % 40 === 0) await new Promise(r => setTimeout(r)); const f = st.flatten({ ...ctx, [s.key]: o }, only); set.options.push({ name: o, out: f.out, F: over(f.out, only), picks: f.picks }); for (const t of f.sets.values()) if (!done.has(t.key)) queue.push({ s: t, ctx: { ...ctx, [s.key]: o } }); }
    const mark = (p, k) => (set.touched.get(p) || set.touched.set(p, new Set()).get(p)).add(k), first = set.options[s.options.indexOf(cur)], A = first.out, scope = s.path === '/' ? '/' : s.path + '/', has = p => A[p];
    for (const opt of set.options) { if (opt === first) continue; const B = opt.out; for (const p in B) { if (!(p === s.path || p.startsWith(scope) || p.startsWith(s.path + '.'))) continue; const sp = B[p], prim = sp.specType === PRIM;
        if (prim) { if (!has(p) && has(p.slice(0, p.lastIndexOf('/')))) mark(p, 'show'); if (!union[p]) union[p] = sp; continue; }
        const i = p.indexOf('.', p.lastIndexOf('/')), o = p.slice(0, i), a = p.slice(i + 1); if (!union[p]) union[p] = sp; if (!A[o]) continue; if (equal(sp, A[p])) continue;
        if (a === 'visibility') mark(o, 'vis'); else if (a === 'material:binding') mark(o, 'mat'); else if (XF.test(a)) mark(o, 'xf'); else if (GEO.test(a) && !/^primvars:display/.test(a)) mark(o, 'geo'); else mark(o, 'param'); }
      for (const p in A) if ((p.startsWith(scope)) && !B[p]) { if (A[p].specType === PRIM) { if (B[p.slice(0, p.lastIndexOf('/'))]) mark(p, 'show'); } else { const i = p.indexOf('.', p.lastIndexOf('/')), o = p.slice(0, i), a = p.slice(i + 1); if (B[o]) { if (a === 'visibility') mark(o, 'vis'); else if (a === 'material:binding') mark(o, 'mat'); else if (XF.test(a)) mark(o, 'xf'); } } } } }
  // alternatives that need their own copy: changed geometry, changed material values
  const matRoot = p => { while (p) { if (union[p]?.fields.typeName === 'Material') return p; p = p.slice(0, p.lastIndexOf('/')); } };
  for (const set of found) { set.alt = []; for (const [i, o] of set.options.entries()) { const m = set.alt[i] = {}; if (i === set.current) continue; for (const [p, k] of set.touched) { const src = o.F, root = k.has('geo') ? p : k.has('param') ? matRoot(p) : null; if (!root || m[root] || !src(root)) continue; const q = root + '__' + (set.name + '_' + o.name).replace(/\W/g, '_'); m[root] = q; for (const key of new Set([...kidsOf(union, root), ...kidsOf(o.out, root)])) { const g = src(key); if (!g) continue; const c = { specType: g.specType, fields: { ...g.fields } }; if (c.fields.connectionPaths) c.fields.connectionPaths = c.fields.connectionPaths.map(x => x.startsWith(root) ? q + x.slice(root.length) : x); union[q + key.slice(root.length)] = c; } } } }
  progress('Reading textures'); const { assets, lost } = await textures(union, files);
  progress('Building geometry'); const comp = new Composer(new THREE.LoadingManager()), group = comp.compose({ specsByPath: union }, assets, {}, ''), at = new Map(); (function walk(o, p) { for (const c of o.children) { const q = p + '/' + c.name; at.set(q, c); walk(c, q); } })(group, '');
  for (const p in union) if (union[p].fields?.typeName === 'Material') comp.mat(p); await Promise.all(comp.texturePromises); const pathOf = new Map(); for (const [q, o] of at) if (!pathOf.has(o)) pathOf.set(o, q); const obj = p => at.get(p), hid = v => v?.fields.default === 'invisible';
  for (const p in union) if (p.endsWith('.visibility') && hid(union[p])) { const o = obj(p.slice(0, -11)); if (o && base.out[p]) o.visible = false; } for (const [p, o] of at) if (!base.out[p] && (base.out[p.slice(0, p.lastIndexOf('/'))])) o.visible = false;
  const binds = new Map(); for (const k in union) if (k.endsWith('.material:binding')) { const t = union[k].fields.targetPaths?.[0]; (binds.get(t) || binds.set(t, []).get(t)).push(k); } const boundTo = (F, mat, out) => [...new Set([...(binds.get(mat) || []), ...Object.keys(out).filter(k => k.endsWith('.material:binding'))])].filter(k => F(k)?.fields.targetPaths?.[0] === mat).map(k => k.slice(0, -17));
  const under = (o, fn) => o?.traverse(c => c.isMesh && fn(c)), matAt = (src, p) => { while (p) { const t = src(p + '.material:binding')?.fields.targetPaths?.[0]; if (t) return t; p = p.slice(0, p.lastIndexOf('/')); } };
  const sets = []; for (const set of found) { const out = { name: set.name, source: 'USD variant set', at: set.path, current: Math.max(0, set.current), options: [] };
    for (const [i, o] of set.options.entries()) { const F = o.F, acts = [], alt = set.alt[i], show = (p, v) => obj(p) && acts.push({ do: 'show', node: obj(p), v });
      for (const [p, k] of set.touched) { const prim = F(p); if (k.has('show')) show(p, !!prim && !hid(F(p + '.visibility'))); if (k.has('vis')) show(p, !hid(F(p + '.visibility'))); if (!prim) continue;
        if (k.has('mat')) { if (union[p]?.fields.typeName === 'GeomSubset') { const par = p.slice(0, p.lastIndexOf('/')), subs = Object.keys(union).filter(x => x.startsWith(par + '/') && union[x].fields?.typeName === 'GeomSubset'), t = matAt(F, p); if (obj(par) && t) acts.push({ do: 'mat', node: obj(par), slot: subs.indexOf(p), mat: comp.mat(t) }); } else under(obj(p), c => { const q = pathOf.get(c) || p, t = matAt(F, q); if (t) acts.push({ do: 'mat', node: c, mat: comp.mat(t) }); }); }
        if (k.has('xf') && obj(p)) { const d = new THREE.Object3D(), a = {}; for (const key in o.out) if (key.startsWith(p + '.')) { const v = o.out[key].fields.default; if (v !== undefined) a[key.slice(p.length + 1)] = v; } comp.applyTransform(d, prim.fields, a); d.updateMatrix(); acts.push({ do: 'xf', node: obj(p), m: d.matrix.toArray() }); } }
      for (const j in set.alt) for (const [r, q] of Object.entries(set.alt[j])) if (union[r].fields.typeName !== 'Material') show(q, +j === i); for (const j in set.alt) for (const r of Object.keys(set.alt[j])) if (union[r].fields.typeName !== 'Material') { if (!acts.some(x => x.do === 'show' && x.node === obj(r))) show(r, !alt[r]); } else for (const b of boundTo(F, r, o.out)) under(obj(b), c => { if (!acts.some(x => x.do === 'mat' && x.node === c)) acts.push({ do: 'mat', node: c, mat: comp.mat(alt[r] || r) }); });
      for (const { path, sel, via } of o.picks) if (via.includes(`{${set.name}=${o.name}}`)) for (const n in sel) { const t = found.find(x => x.path === path && x.name === n); if (t && t !== set) acts.push({ do: 'set', target: t, option: Math.max(0, t.options.findIndex(x => x.name === sel[n])) }); } // a package chooses in other sets
      out.options.push({ name: o.name, acts }); } set.result = out; sets.push(out); }
  for (const s of sets) { for (const o of s.options) for (const a of o.acts) if (a.do === 'set') a.set = a.target.result, delete a.target; if (s.options.some(o => o.acts.some(a => a.do === 'set'))) s.kind = 'package'; }
  const packs = found.filter(f => f.result.kind === 'package'); // a package also changes what its children change: keep only its choices
  for (const f of packs) for (const o of f.result.options) if (o.acts.some(a => a.do === 'set')) o.acts = o.acts.filter(a => a.do === 'set');
  const clips = group.animations || []; return { scene: group, sets: sets.filter(s => s.options.length > 1 || s.options.some(o => o.acts.length)), materials: [...comp.lib.values()], clips, unit: 1, upFixed: true, format: 'USD', notes: [...[...st.missing].map(m => 'Missing file: ' + m), ...lost], usd: { variants: found.length, layers: st.layers?.size ?? 1, missing: st.missing.size + lost.length, metal: 0 } };
}

// Points every texture reference at a dropped file: relative, absolute or Windows paths all match, by the longest shared ending.
async function textures(union, files) { const assets = {}, lost = new Set(), names = Object.keys(files), norm = p => p.replace(/^@|@$/g, '').replace(/\\/g, '/').toLowerCase(), byName = new Map(), done = new Map(); for (const n of names) { const b = norm(n).split('/').pop(); (byName.get(b) || byName.set(b, []).get(b)).push(n); }
  for (const p in union) { if (!/\.inputs:file$|\.inputs:[\w:]*(file|texture)$/i.test(p)) continue; const sp = union[p], v = sp.fields.default, raw = typeof v === 'string' ? v : v?.path; if (!raw) continue; const want = norm(raw), b = want.split('/').pop(), stem = b.replace(/\.\w+$/, ''); let hit = done.get(want);
    if (hit === undefined) { let c = byName.get(b) || names.filter(n => norm(n).split('/').pop().replace(/\.\w+$/, '') === stem && IMG.test(n)); const parts = want.split('/').reverse(), score = n => { const q = norm(n).split('/').reverse(); let i = 0; while (i < q.length && q[i] === parts[i]) i++; return i; }; c = [...c].sort((a, b) => score(b) - score(a)); hit = null; if (c[0]) try { const data = await picture(files[c[0]], c[0]); if (data) { hit = 'tex' + done.size + '_' + stem.replace(/[^\w]/g, '_') + '.png'; assets[hit] = data; } else lost.add(`Texture format not supported: ${b}. Export textures as PNG or JPG.`); } catch (e) { lost.add(`Texture could not be read: ${b}`); } else lost.add('Missing texture: ' + b); done.set(want, hit); }
    union[p] = { ...sp, fields: { ...sp.fields, default: hit || '' } }; }
  return { assets, lost: [...lost] }; }
const IMG = /\.(png|jpe?g|webp|avif|bmp|tga|tiff?|exr)$/i;
// EXR: half float to 8 bit. Normal maps may hold directions from -1 to 1, colours are brought to screen values.
async function exr(b, name) { const L = new (await import('three/addons/loaders/EXRLoader.js')).EXRLoader(); L.setDataType(THREE.FloatType); const d = L.parse(b), w = d.width, h = d.height, ch = d.data.length / (w * h), rough = /_(nro|nrm|nor|normal)/i.test(name); let lo = 0; for (let i = 0; i < d.data.length; i += 97) if (d.data[i] < lo) lo = d.data[i]; const out = new Uint8ClampedArray(w * h * 4), sg = lo < -.02; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * ch, o = (y * w + x) * 4; for (let c = 0; c < 3; c++) { let v = d.data[s + (ch < 3 ? 0 : c)]; v = rough ? (sg ? v * .5 + .5 : v) : v <= .0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - .055; out[o + c] = v * 255; } out[o + 3] = 255; } return { width: w, height: h, data: out }; }
export async function picture(u, name) { if (/\.(png|jpe?g|webp|avif|bmp|gif)$/i.test(name)) return u; const b = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); let d; if (/\.exr$/i.test(name)) d = await exr(b, name); else if (/\.tga$/i.test(name)) d = new (await import('three/addons/loaders/TGALoader.js')).TGALoader().parse(b); else if (/\.tiff?$/i.test(name)) d = new (await import('three/addons/loaders/TIFFLoader.js')).TIFFLoader().parse(b); else return null;
  const c = new OffscreenCanvas(d.width, d.height), px = new ImageData(new Uint8ClampedArray(d.data.buffer, d.data.byteOffset, d.width * d.height * 4), d.width, d.height); c.getContext('2d').putImageData(px, 0, 0); return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); }
