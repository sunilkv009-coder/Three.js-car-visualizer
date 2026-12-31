# Many switches: a scene shaped like a production DeltaGen export. python tests/make_many.py outdir prims sets
import sys, os, random
from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf, Vt
out, prims, sets = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); os.makedirs(out, exist_ok=True); random.seed(1); P = out + '/part.usdc'
if os.path.exists(P): os.remove(P)
st = Usd.Stage.CreateNew(P); UsdGeom.SetStageUpAxis(st, 'Z'); UsdGeom.SetStageMetersPerUnit(st, .001); car = UsdGeom.Xform.Define(st, '/Part').GetPrim(); st.SetDefaultPrim(car); mats = []
for i in range(200): m = UsdShade.Material.Define(st, f'/Part/Materials/M{i}'); s = UsdShade.Shader.Define(st, f'/Part/Materials/M{i}/S'); s.CreateIdAttr('UsdPreviewSurface'); s.CreateInput('diffuseColor', Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(random.random(), random.random(), random.random())); m.CreateSurfaceOutput().ConnectToSource(s.ConnectableAPI(), 'surface'); mats.append(m)
parts = []
with Sdf.ChangeBlock() if False else open(os.devnull) as _:
    for i in range(prims):
        p = f'/Part/G{i // 400}/N{i // 20 % 20}/P{i}'; g = UsdGeom.Mesh.Define(st, p); x, y = random.uniform(-900, 900), random.uniform(-2200, 2200); z = random.uniform(200, 1400); g.CreatePointsAttr([(x, y, z), (x + 40, y, z), (x + 40, y + 40, z + 5), (x, y + 40, z)]); g.CreateFaceVertexCountsAttr([4]); g.CreateFaceVertexIndicesAttr([0, 1, 2, 3]); g.CreateNormalsAttr([(0, 0, 1)] * 4); UsdShade.MaterialBindingAPI.Apply(g.GetPrim()).Bind(mats[i % 200]); g.GetPrim().CreateAttribute('userProperties:id', Sdf.ValueTypeNames.String).Set(f'id{i}'); parts.append(p)
root = car
for k in range(sets):
    v = root.GetVariantSets().AddVariantSet(f'Set_{k}'); look = k % 3 == 0; opts = ['on', 'off'] if not look else [f'Look{j}' for j in range(6)]; mine = random.sample(parts, 60); [st.GetPrimAtPath(q).RemoveProperty('material:binding') for q in mine if look]
    for j, o in enumerate(opts):
        v.AddVariant(o); v.SetVariantSelection(o)
        with v.GetVariantEditContext():
            for p in mine:
                q = st.OverridePrim(p)
                if look: UsdShade.MaterialBindingAPI.Apply(q).Bind(mats[(k * 7 + j) % 200])
                else: UsdGeom.Imageable(q).CreateVisibilityAttr().Set('inherited' if o == 'on' else 'invisible')
    v.SetVariantSelection(opts[0])
for k in range(0, 0): pass
st.GetRootLayer().Save(); R = out + '/main.usdc'
if os.path.exists(R): os.remove(R)
r = Usd.Stage.CreateNew(R); UsdGeom.SetStageUpAxis(r, 'Z'); UsdGeom.SetStageMetersPerUnit(r, .001); c = UsdGeom.Xform.Define(r, '/Scene'); r.SetDefaultPrim(c.GetPrim()); r.DefinePrim('/Scene/Linked', 'Xform').GetReferences().AddReference('./part.usdc'); r.GetRootLayer().Save(); print('prims', prims, 'sets', sets)
