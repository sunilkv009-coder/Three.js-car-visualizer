# The USD test car dressed like a real DeltaGen export: its naming, its preview values, a ground plane, ANIM groups, EXR normals.
import re, os, numpy as np
from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf
out = 'tests/dg'; os.makedirs(out + '/textures', exist_ok=True); st = Usd.Stage.Open('tests/usd/car.usdz'); t = st.Flatten().ExportToString()
N = {'Paint_1_Carmine_11': 'E_xoxox_Carbody_Lacquer_Trimcolor', 'Paint_2_Carmine_10': 'E_CRoxox_Default_Chrome_Glo', 'Glass_1': 'E_xogGLo001_Default_Glass_WhiteClr', 'Brakelight_13': 'E_xogGLo031_Default_Glass_RedMky', 'Mirror_15': 'E_xogGLo052_Default_Glass_MirrorOut', 'Tireside_18': 'E_xogRUo007_Default_Rubber_BlackTireSidewall17', 'Tiretread_19': 'E_xogRUo003_Default_Rubber_BlackTireThread', 'Interior_1_3': 'I_xoxox_SeatSoftF_Trim_Trimcolor', 'Interior_2_7': 'I_xoxox_CrashPadMid_Trim_Trimcolor', 'Interior_3_Carmine_6': 'I_xoxox_Headlining_Trim_Trimcolor', 'Floormat_4': 'I_NNoxox_Default_Carpet_Black', 'Rim1_21': 'E_xogMEo017_Default_Metal_SilverGlo', 'Rim2_20': 'E_xogMEo007_Default_Metal_BlackMat', 'Disc_17': 'E_xogMEo018_Default_Metal_BrakeDisc', 'Black_2': 'E_CAoxox_Default_Plastic_BlackMat', 'Panel_Sides_28': 'E_EBoxox_Default_Plastic_EbonyBlack', 'Mechanical_0': 'E_xogBPo001_Default_Blackplane_Black'}
for a, b in N.items(): t = re.sub(r'(?<![A-Za-z0-9_])' + a + r'(?![A-Za-z0-9_])', b, t)
t = re.sub('BodyDoorLColor1(?=[/">])', 'ANIM_DOOR_FL', t); t = re.sub('BodyDoorRColor1(?=[/">])', 'ANIM_DOOR_FR', t); l = Sdf.Layer.CreateAnonymous('.usda'); l.ImportFromString(t); s = Usd.Stage.Open(l)
V = {'Carbody': (.8235, 0, .521, 1, 4), 'Chrome_Glo': (0, .73, 0, 1, 4), 'WhiteClr': (1, 1, 0, .02, 1.5), 'RedMky': ((1, .016, 0), 0, 0, .25, 1.5), 'MirrorOut': (.8235, 0, .521, 1, 4), 'Rubber': (.216, 0, .447, 1, 2.5), 'Trim_Trimcolor': (.016, 0, .521, 1, 4), 'Carpet': (.012, 0, .66, 1, 4), 'SilverGlo': (.279, .169, 0, 1, 4), 'BlackMat': (.021, 0, .521, 1, 4), 'BrakeDisc': (.0097, .305, .325, 1, 4), 'EbonyBlack': (.013, 0, .305, 1, 1.45), 'Blackplane': (0, 0, .521, 1, 4)}
for p in s.Traverse():
    if p.GetTypeName() != 'Shader' or p.GetAttribute('info:id').Get() != 'UsdPreviewSurface': continue
    for k, (d, sp, r, o, ior) in V.items():
        if k in str(p.GetPath()):
            sh = UsdShade.Shader(p); C = Sdf.ValueTypeNames.Color3f; F = Sdf.ValueTypeNames.Float
            for n, ty, v in (('diffuseColor', C, Gf.Vec3f(d)), ('specularColor', C, Gf.Vec3f(sp)), ('roughness', F, r), ('metallic', F, 0), ('opacity', F, o), ('ior', F, ior), ('useSpecularWorkflow', Sdf.ValueTypeNames.Int, 0)): i = sh.CreateInput(n, ty); i.DisconnectSource(); i.Set(v)
            break
up = UsdGeom.GetStageUpAxis(s); g = UsdGeom.Mesh.Define(s, '/Car/GROUND_Plane/GROUND_PLANE'); b = UsdGeom.BBoxCache(0, ['default']).ComputeWorldBound(s.GetPrimAtPath('/Car')).ComputeAlignedRange(); z = b.GetMin(); M = s.GetPrimAtPath('/Car'); iv = UsdGeom.Xformable(M).ComputeLocalToWorldTransform(0).GetInverse(); L = 8 * (1 / UsdGeom.GetStageMetersPerUnit(s)) / 2; c = b.GetMidpoint()
Q = [(-L, -L), (L, -L), (L, L), (-L, L)]; P = [Gf.Vec3d(c[0] + x, c[1] + y, z[2]) if up == 'Z' else Gf.Vec3d(c[0] + x, z[1], c[2] + y) for x, y in Q]; g.CreatePointsAttr([Gf.Vec3f(iv.Transform(q)) for q in P]); g.CreateFaceVertexCountsAttr([4]); g.CreateFaceVertexIndicesAttr([0, 1, 2, 3]); s.GetRootLayer().Export(out + '/car.usdc'); print('ok')
