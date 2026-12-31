# Writes a DeltaGen-style USD export (cm, Z-up) with every variant type its release notes list. Uses Pixar's usd-core.
import json, struct, sys, os, numpy as np
from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf, Vt, UsdUtils
src, out = sys.argv[1:3]; os.makedirs(out + '/textures', exist_ok=True)
b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20+n]); B = b[28+n:]
CT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); c = NC[a['type']]; t = np.dtype(CT[a['componentType']]); st = v.get('byteStride')
    if st and st != t.itemsize * c: return np.stack([np.frombuffer(B, t, c, o + k * st) for k in range(a['count'])])
    return np.frombuffer(B, t, a['count'] * c, o).reshape(-1, c)
def img(ti):
    s = J['textures'][ti].get('source'); im = J['images'][s]; v = J['bufferViews'][im['bufferView']]; ext = 'png' if 'png' in im['mimeType'] else 'jpg'; p = f'textures/t{s}.{ext}'; open(f'{out}/{p}', 'wb').write(B[v.get('byteOffset', 0):][:v['byteLength']]); return p
def name(s): return ''.join(c if c.isalnum() else '_' for c in (s or 'Black')) or 'x'
geo = Usd.Stage.CreateNew(out + '/geo/car_geo.usdc') if os.makedirs(out + '/geo', exist_ok=True) is None else None
def setup(st): UsdGeom.SetStageUpAxis(st, UsdGeom.Tokens.z); UsdGeom.SetStageMetersPerUnit(st, 0.01)
setup(geo); car = UsdGeom.Xform.Define(geo, '/Car'); geo.SetDefaultPrim(car.GetPrim()); UsdGeom.Scope.Define(geo, '/Car/Materials')
def material(path, col, metal, rough, coat=0, opacity=1, tex=None, emis=None):
    m = UsdShade.Material.Define(geo, path); s = UsdShade.Shader.Define(geo, path + '/Surface'); s.CreateIdAttr('UsdPreviewSurface'); F = Sdf.ValueTypeNames
    c = s.CreateInput('diffuseColor', F.Color3f)
    if tex:
        r = UsdShade.Shader.Define(geo, path + '/st'); r.CreateIdAttr('UsdPrimvarReader_float2'); r.CreateInput('varname', F.String).Set('st'); t = UsdShade.Shader.Define(geo, path + '/Diffuse'); t.CreateIdAttr('UsdUVTexture'); t.CreateInput('file', F.Asset).Set('../' + tex); t.CreateInput('st', F.Float2).ConnectToSource(r.CreateOutput('result', F.Float2)); t.CreateInput('wrapS', F.Token).Set('repeat'); t.CreateInput('wrapT', F.Token).Set('repeat'); c.ConnectToSource(t.CreateOutput('rgb', F.Float3))
    else: c.Set(Gf.Vec3f(*col))
    s.CreateInput('metallic', F.Float).Set(metal); s.CreateInput('roughness', F.Float).Set(rough); s.CreateInput('clearcoat', F.Float).Set(coat); s.CreateInput('opacity', F.Float).Set(opacity)
    if emis: s.CreateInput('emissiveColor', F.Color3f).Set(Gf.Vec3f(*emis))
    m.CreateSurfaceOutput().ConnectToSource(s.ConnectableAPI(), 'surface'); return m
mats = []
for i, m in enumerate(J['materials']):
    p = m.get('pbrMetallicRoughness', {}); e = m.get('extensions', {}); c = p.get('baseColorFactor', [1, 1, 1, 1]); t = p.get('baseColorTexture'); glass = 'KHR_materials_transmission' in e
    mats.append(material(f"/Car/Materials/{name(m.get('name'))}_{i}", c[:3], p.get('metallicFactor', 1), p.get('roughnessFactor', 1), e.get('KHR_materials_clearcoat', {}).get('clearcoatFactor', 0), .25 if glass else 1, img(t['index']) if t else None, None if 'emissiveTexture' in m else m.get('emissiveFactor')))
Z = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float) # glTF Y-up -> Z-up
def mesh(path, pr, twist=0):
    P = acc(pr['attributes']['POSITION']).astype(float); N = acc(pr['attributes']['NORMAL']).astype(float); I = acc(pr['indices']).reshape(-1)
    if twist: # an alternative rim: spokes swept round the axle
        r = np.hypot(P[:, 1], P[:, 2]); a = twist * r; c, s = np.cos(a), np.sin(a); P = np.stack([P[:, 0], P[:, 1]*c - P[:, 2]*s, P[:, 1]*s + P[:, 2]*c], 1); N = np.stack([N[:, 0], N[:, 1]*c - N[:, 2]*s, N[:, 1]*s + N[:, 2]*c], 1)
    g = UsdGeom.Mesh.Define(geo, path); g.CreatePointsAttr(Vt.Vec3fArray.FromNumpy((P * 100).astype('f4'))); g.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(N.astype('f4').copy())); g.SetNormalsInterpolation('vertex'); g.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(I.astype('i4'))); g.CreateFaceVertexCountsAttr(Vt.IntArray([3] * (len(I) // 3))); g.CreateSubdivisionSchemeAttr('none')
    if 'TEXCOORD_0' in pr['attributes']: uv = acc(pr['attributes']['TEXCOORD_0']).astype('f4').copy(); uv[:, 1] = 1 - uv[:, 1]; UsdGeom.PrimvarsAPI(g).CreatePrimvar('st', Sdf.ValueTypeNames.TexCoord2fArray, 'vertex').Set(Vt.Vec2fArray.FromNumpy(uv))
    if 'material' in pr: UsdShade.MaterialBindingAPI.Apply(g.GetPrim()).Bind(mats[pr['material']])
    return g
paths = {}; used = set()
def add(i, parent):
    d = J['nodes'][i]; nm = name(d.get('name')); k = nm; c = 1
    while parent + '/' + k in used: c += 1; k = f'{nm}_{c}'
    p = parent + '/' + k; used.add(p); mt = d.get('matrix')
    if mt: tr = Gf.Transform(Gf.Matrix4d(*[float(v) for v in mt]) * (Gf.Matrix4d().SetRotate(Gf.Rotation(Gf.Vec3d(1, 0, 0), 90)) if parent == '/Car' else Gf.Matrix4d(1))); q0 = tr.GetRotation().GetQuat(); d = {**d, 'translation': list(tr.GetTranslation()), 'rotation': [*q0.GetImaginary(), q0.GetReal()], 'scale': list(tr.GetScale())}
    paths[d.get('name')] = p; x = UsdGeom.Xform.Define(geo, p); t = d.get('translation', [0, 0, 0]); x.AddTranslateOp().Set(Gf.Vec3d(*[v * 100 for v in t])); q = d.get('rotation')
    x.AddRotateXYZOp().Set(Gf.Vec3f(0, 0, 0))
    if q: x.AddOrientOp().Set(Gf.Quatf(float(q[3]), *[float(v) for v in q[:3]]))
    if 'scale' in d: x.AddScaleOp().Set(Gf.Vec3f(*d['scale']))
    if 'mesh' in d:
        for j, pr in enumerate(J['meshes'][d['mesh']]['primitives']):
            if (d.get('name') or '').endswith('Rim'):
                if j == 0: UsdGeom.Xform.Define(geo, p + '/RimSwitch'); UsdGeom.Xform.Define(geo, p + '/RimSwitch/Aero'); UsdGeom.Xform.Define(geo, p + '/RimSwitch/Swept')
                mesh(f'{p}/RimSwitch/Aero/Mesh_{j}', pr); mesh(f'{p}/RimSwitch/Swept/Mesh_{j}', pr, 2.2)
            else: mesh(f'{p}/Mesh_{j}', pr)
    for c in d.get('children', []): add(c, p)
for r in J['scenes'][0]['nodes']: add(r, '/Car')
geo.GetRootLayer().Save()
# ---- scene layer: references the geometry file and owns the variants
st = Usd.Stage.CreateNew(out + '/car.usda'); setup(st); root = UsdGeom.Xform.Define(st, '/Car').GetPrim(); st.SetDefaultPrim(root); root.GetReferences().AddReference('./geo/car_geo.usdc')
rm = Gf.Rotation(Gf.Vec3d(1, 0, 0), 90)
def vset(name, opts, fn, default=0):
    v = root.GetVariantSets().AddVariantSet(name)
    for o in opts:
        v.AddVariant(o); v.SetVariantSelection(o)
        with v.GetVariantEditContext(): fn(o)
    v.SetVariantSelection(opts[default])
bodies = [p for p in st.Traverse() if p.IsA(UsdGeom.Mesh) and any((x := UsdShade.MaterialBindingAPI(p).GetDirectBinding().GetMaterialPath().name).startswith(k) for k in ['Paint_1_Carmine'])]
M = lambda k: next(UsdShade.Material(p) for p in st.Traverse() if p.IsA(UsdShade.Material) and p.GetName().startswith(k)); bp = [p.GetPath() for p in bodies]
vset('Exterior_Colour', ['Carmine', 'Pearl', 'Graphite'], lambda o: [UsdShade.MaterialBindingAPI.Apply(st.OverridePrim(p)).Bind(M('Paint_1_' + o)) for p in bp])            # look set
rims = [p.GetPath() for p in st.Traverse() if p.GetName() == 'RimSwitch']
def rim(o):                                                                                                                                                                      # switch
    for r in rims:
        for k in ['Aero', 'Swept']: UsdGeom.Imageable(st.OverridePrim(r.AppendChild(k))).CreateVisibilityAttr('inherited' if k == o else 'invisible')
vset('Rims', ['Aero', 'Swept'], rim)
def doors(o):                                                                                                                                                                    # object set: transforms
    for side, z in [('L', -46), ('R', 46)]: UsdGeom.Xformable(st.OverridePrim(paths[f'BodyDoor{side}Color1'])).GetPrim().GetAttribute('xformOp:rotateXYZ').Set(Gf.Vec3f(*( (24, 0, z) if o == 'Open' else (0, 0, 0))))
vset('Doors', ['Closed', 'Open'], doors)
g = next(p.GetPath() for p in st.Traverse() if p.IsA(UsdShade.Material) and p.GetName().startswith('Glass'))
def tint(o): st.OverridePrim(g.AppendChild('Surface')).GetAttribute('inputs:opacity').Set({'Clear': .25, 'Privacy': .85}[o])                                                      # code state: material value
vset('Glass_tint', ['Clear', 'Privacy'], tint)
def box(o):                                                                                                                                                                      # geometry set: exists only in one option
    if o == 'None': return
    c = UsdGeom.Mesh.Define(st, '/Car/RoofBox'); P = [(x, y, z) for x in (-38, 38) for y in (-20, 95) for z in (118, 146)]; c.CreatePointsAttr(P); c.CreateFaceVertexCountsAttr([4]*6); c.CreateFaceVertexIndicesAttr([0,1,3,2, 4,6,7,5, 0,4,5,1, 2,3,7,6, 0,2,6,4, 1,5,7,3]); c.CreateSubdivisionSchemeAttr('none'); UsdShade.MaterialBindingAPI.Apply(c.GetPrim()).Bind(M('Paint_2'))
vset('Roof_box', ['None', 'Fitted'], box)
# package: one choice that drives the others
pk = UsdGeom.Xform.Define(st, '/Packages').GetPrim(); root.GetVariantSets()
vs = root.GetVariantSets().AddVariantSet('Package')
for o, sel in {'Street': dict(Exterior_Colour='Carmine', Rims='Aero'), 'Night': dict(Exterior_Colour='Graphite', Rims='Swept', Glass_tint='Privacy')}.items():
    vs.AddVariant(o); vs.SetVariantSelection(o)
    with vs.GetVariantEditContext():
        for k, v in sel.items(): root.GetVariantSets().GetVariantSet(k).SetVariantSelection(v)
vs.SetVariantSelection('Street'); st.GetRootLayer().Save()
UsdUtils.CreateNewUsdzPackage(out + '/car.usda', out + '/car.usdz'); s = Usd.Stage.Open(out + '/car.usdz'); print('sets', {n: s.GetPrimAtPath('/Car').GetVariantSet(n).GetVariantNames() for n in s.GetPrimAtPath('/Car').GetVariantSets().GetNames()})
# Same car as one binary crate, and as a thin root over a sublayer
Usd.Stage.Open(out + '/car.usda').GetRootLayer().Export(out + '/car_bin.usdc')
from pxr import Sdf
l = Sdf.Layer.CreateNew(out + '/car_layers.usda'); r = Sdf.Layer.FindOrOpen(out + '/car.usda'); l.subLayerPaths.append('car_bin.usdc'); l.defaultPrim = r.defaultPrim
for k in ('metersPerUnit', 'upAxis'): l.pseudoRoot.SetInfo(k, r.pseudoRoot.GetInfo(k))
l.Save()
