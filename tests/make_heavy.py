# A heavy version of the USD test car: every triangle split 4x per level. python tests/make_heavy.py in.usda out.usdc levels
import sys, numpy as np
from pxr import Usd, UsdGeom, Vt
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
st = Usd.Stage.Open(a[0]); st = Usd.Stage.Open(st.Flatten()) if len(a) > 3 else st; total = 0
for p in st.Traverse(Usd.TraverseInstanceProxies(Usd.PrimAllPrimsPredicate)):
    if not p.IsA(UsdGeom.Mesh): continue
    m = UsdGeom.Mesh(p); c = np.array(m.GetFaceVertexCountsAttr().Get()); i = np.array(m.GetFaceVertexIndicesAttr().Get())
    if not len(c) or not (c == 3).all(): continue
    P = np.array(m.GetPointsAttr().Get(), 'f4'); extra = [(m.GetNormalsAttr(), None)] if m.GetNormalsAttr().HasAuthoredValue() else []; extra += [(q.GetAttr(), q) for q in UsdGeom.PrimvarsAPI(p).GetPrimvars() if q.HasAuthoredValue() and q.GetInterpolation() == 'vertex' and not q.IsIndexed()]; X = [np.array(e[0].Get(), 'f4') for e in extra]
    if any(len(x) != len(P) for x in X): continue
    t = i.reshape(-1, 3)
    for _ in range(int(a[2])):
        e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); u, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(-1); n, f = len(P), len(t); mid = lambda A: np.concatenate([A, (A[u[:, 0]] + A[u[:, 1]]) / 2]); P = mid(P); X = [mid(x) for x in X]; ab, bc, ca = inv[:f] + n, inv[f:2*f] + n, inv[2*f:] + n; t = np.concatenate([np.stack(k, 1) for k in ((t[:, 0], ab, ca), (ab, t[:, 1], bc), (ca, bc, t[:, 2]), (ab, bc, ca))])
    m.GetPointsAttr().Set(Vt.Vec3fArray.FromNumpy(P.astype('f4'))); m.GetFaceVertexCountsAttr().Set(Vt.IntArray.FromNumpy(np.full(len(t), 3, 'i4'))); m.GetFaceVertexIndicesAttr().Set(Vt.IntArray.FromNumpy(t.reshape(-1).astype('i4')))
    for (at, _), x in zip(extra, X): at.Set((Vt.Vec3fArray if x.shape[1] == 3 else Vt.Vec2fArray).FromNumpy(x.astype('f4')))
    total += len(t)
st.GetRootLayer().Export(a[1]); print('triangles', total)
