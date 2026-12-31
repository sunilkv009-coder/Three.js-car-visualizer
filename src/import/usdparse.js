// Text and binary USD layers -> one flat spec table. Covers what three.js' readers skip:
// variant sets, over / class prims, and references, payloads and sublayers in binary files.
import { USDCParser } from 'three/addons/loaders/usd/USDCParser.js';

export class CrateParser extends USDCParser {
  _readScalarValue(type) { const r = this.reader, str = i => this.tokens[this.strings[i]] ?? '', num = () => r.readUint64();
    const ref = pay => { const file = str(r.readUint32()), prim = this.paths[r.readUint32()] || ''; if (!pay || this.version.minor >= 8 || this.version.major > 0) { r.readFloat64(); r.readFloat64(); } if (!pay) this._readScalarValue(31); return { assetPath: file, primPath: prim }; };
    const list = (read) => { const f = r.readUint8(), got = {}; for (const [b, k] of [[2, 'explicit'], [4, 'add'], [32, 'prepend'], [64, 'append'], [8, 'del'], [16, 'order']]) if (f & b) { got[k] = []; for (let n = num(); n > 0; n--) got[k].push(read()); } return [].concat(got.explicit || [], got.prepend || [], got.add || [], got.append || []); };
    if (type === 35) return list(() => ref(false)); if (type === 55) return list(() => ref(true)); if (type === 47) return [ref(true)];
    if (type === 33) return list(() => str(r.readUint32())); if (type === 32) return list(() => this.tokens[r.readUint32()]);
    if (type === 50) { const o = []; for (let n = num(); n > 0; n--) o.push(str(r.readUint32())); return o; } if (type === 49) return null; return super._readScalarValue(type); }
}

const WS = /[\s,;]/;
export function parseText(t) {
  let i = 0; const specs = { '/': { specType: 7, fields: {} } }, N = t.length;
  const skip = () => { for (;;) { while (i < N && WS.test(t[i])) i++; if (t[i] === '#') { while (i < N && t[i] !== '\n') i++; } else return; } };
  const word = () => { skip(); const s = i; while (i < N && !/[\s,;=(){}[\]"'@<>#]/.test(t[i])) i++; return t.slice(s, i); };
  const str = () => { const q = t[i]; if (t.startsWith(q + q + q, i)) { const e = t.indexOf(q + q + q, i + 3), s = t.slice(i + 3, e); i = e + 3; return s; } let o = ''; i++; while (t[i] !== q) { if (t[i] === '\\') { i++; o += { n: '\n', t: '\t' }[t[i]] ?? t[i]; } else o += t[i]; i++; } i++; return o; };
  const eat = c => { skip(); if (t[i] === c) { i++; return true; } return false; };
  const refTail = o => { while (t[i] === ' ') i++; if (t[i] === '<') { const e = t.indexOf('>', i); o.primPath = t.slice(i + 1, e); i = e + 1; } while (t[i] === ' ') i++; if (t[i] === '(') value(); return o; };
  const numbers = () => { const e = t.indexOf(']', i); let a = new Float64Array(1024), n = 0, s = -1; for (; i <= e; i++) { const c = t.charCodeAt(i); if (c > 42 && c !== 44) { if (c === 93) { if (s >= 0) { if (n === a.length) a = grow(a); a[n++] = +t.slice(s, i); } break; } if (s < 0) s = i; } else if (s >= 0) { if (n === a.length) a = grow(a); a[n++] = +t.slice(s, i); s = -1; } } i = e + 1; return a.subarray(0, n); };
  const grow = a => { const b = new Float64Array(a.length * 2); b.set(a); return b; };
  function value() { skip(); const c = t[i]; if (c === '"' || c === "'") return str();
    if (c === '@') { const d = t.startsWith('@@@', i) ? 3 : 1, e = t.indexOf('@'.repeat(d), i + d), o = { assetPath: t.slice(i + d, e) }; i = e + d; return refTail(o); }
    if (c === '<') { const e = t.indexOf('>', i), p = t.slice(i + 1, e); i = e + 1; return { path: p }; }
    if (c === '(') { i++; const a = []; while (!eat(')')) { const v = value(); Array.isArray(v) ? a.push(...v) : a.push(v); skip(); if (t[i] === '=') { i++; value(); } } return a; }
    if (c === '[') { i++; skip(); if (/[-+.\d(]/.test(t[i])) return numbers(); const a = []; while (!eat(']')) a.push(value()); return a; }
    if (c === '{') { i++; const o = {}; while (!eat('}')) { skip(); let k; if (/["'\-.\d]/.test(t[i]) && !/[A-Za-z]/.test(t[i])) k = /["']/.test(t[i]) ? str() : word().replace(/:$/, ''); else { k = word(); skip(); while (t[i] !== '=' && t[i] !== ':') { k = /["']/.test(t[i]) ? str() : t[i] === '[' ? (i += 2, k) : word(); skip(); } } skip(); if (t[i] === ':' || t[i] === '=') i++; o[k] = value(); } return o; }
    const w = word(); if (!w) { i++; return null; } if (w === 'None') return undefined; if (w === 'true') return true; if (w === 'false') return false; const n = +w; return Number.isNaN(n) ? w : n; }
  const meta = f => { while (!eat(')')) { skip(); if (/["']/.test(t[i])) { str(); continue; } let k = word(), op = ''; if (/^(prepend|append|add|delete|reorder)$/.test(k)) { op = k; k = word(); } if (!k) { i++; continue; } if (!eat('=')) continue; const v = value(); if (op === 'delete' || op === 'reorder') continue;
      if (k === 'variants') f.variantSelection = v; else if (k === 'variantSets') f.variantSetNames = [].concat(v); else if (k === 'references' || k === 'payload' || k === 'inherits' || k === 'specializes') f[k] = (f[k] || []).concat([].concat(v ?? []).map(x => x?.path ? { primPath: x.path } : x)); else if (k === 'subLayers') f.subLayers = [].concat(v).map(x => x.assetPath ?? x); else f[k] = v?.path ?? v; } };
  const fix = (type, v) => { if (v === undefined || v === null) return v; if (v.path !== undefined) return v.path; if (v.assetPath !== undefined) return v.assetPath; if (/^quat/.test(type)) { const a = Array.from(v), o = []; for (let k = 0; k < a.length; k += 4) o.push(a[k + 1], a[k + 2], a[k + 3], a[k]); return o; } if (/^(int|uint)\[/.test(type)) return Int32Array.from(v); if (/\]$/.test(type) && v instanceof Float64Array) return Float32Array.from(v); if (type === 'bool') return !!v; return v; };
  const body = (path, f) => { const kids = f.primChildren || []; for (;;) { if (eat('}') || i >= N) break; skip(); const s = i; let w = word();
      if (w === 'def' || w === 'over' || w === 'class') { skip(); let type = ''; if (t[i] !== '"' && t[i] !== "'") type = word(); skip(); const name = str(), p = (path === '/' ? '' : path) + '/' + name, g = { specifier: { def: 0, over: 1, class: 2 }[w] }; if (type) g.typeName = type; kids.push(name); if (eat('(')) meta(g); specs[p] = { specType: 6, fields: g }; if (eat('{')) body(p, g); continue; }
      if (w === 'variantSet') { skip(); const set = str(), names = []; eat('='); eat('{'); while (!eat('}')) { skip(); const o = str(), p = path + '/{' + set + '=' + o + '}', g = {}; names.push(o); if (eat('(')) meta(g); specs[p] = { specType: 10, fields: g }; if (eat('{')) body(p, g); } specs[path + '/{' + set + '=}'] = { specType: 11, fields: { variantChildren: names } }; (f.variantSetChildren ||= []).push(set); continue; }
      if (w === 'reorder') { while (t[i] !== '=') i++; i++; value(); continue; } let del = false; while (/^(custom|uniform|varying|config|prepend|append|add|delete)$/.test(w)) { if (w === 'delete') del = true; w = word(); } if (!w) { i++; if (i <= s) i = s + 1; continue; }
      let type = w; if (t[i] === '[') { type += '[]'; i += 2; } let name = word(), kind = ''; const m = name.match(/^(.*)\.(connect|timeSamples|spline)$/); if (m) { name = m[1]; kind = m[2]; } let v, had = false; if (eat('=')) { v = value(); had = true; } const g = {}; if (eat('(')) meta(g); if (del) continue; const p = path + '.' + name, old = specs[p]?.fields || {}, rel = type === 'rel', paths = x => [].concat(x ?? []).map(y => y?.path ?? y);
      if (rel) g.targetPaths = paths(v); else if (kind === 'connect') g.connectionPaths = paths(v); else if (kind === 'timeSamples') { const k = Object.keys(v || {}).sort((a, b) => a - b); g.timeSamples = { times: k.map(Number), values: k.map(x => fix(type, v[x])) }; } else if (had) g.default = fix(type, v); if (!rel) g.typeName = type; specs[p] = { specType: rel ? 8 : 1, fields: { ...old, ...g } }; }
    if (kids.length) f.primChildren = kids; };
  skip(); if (eat('(')) meta(specs['/'].fields); body('/', specs['/'].fields); return { specsByPath: specs };
}
export function parseLayer(u) { return String.fromCharCode(...u.subarray(0, 8)) === 'PXR-USDC' ? new CrateParser().parseData(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)) : parseText(new TextDecoder().decode(u)); }
