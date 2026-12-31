import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { simplify, pack, unpack } from './simplify.js';
onmessage = async ({ data: { data, mm, deg, scale, uvs } }) => { try { await MeshoptSimplifier.ready; const g = unpack(data), [r, worst] = simplify(g, mm, deg, scale, uvs); if (r === g) return postMessage({ same: true, worst: 0 }); const d = pack(r); postMessage({ data: d, worst }, [...d.a.map(x => x.array.buffer), d.i.buffer]); } catch (e) { postMessage({ error: String(e) }); } };
