# DeltaGen-style looks: placeholder materials (E_/I_), a library (M_), one on/off variant set per look that references the library,
# and textures the USD never names. Run after make_dg.py.
import os, shutil, numpy as np, imageio.v3 as iio
from pxr import Usd, UsdShade, Sdf, Gf
o = 'tests/looks'; os.makedirs(o + '/materials/textures', exist_ok=True); shutil.copy('tests/dg/car.usdc', o + '/car_model.usdc')
s = Usd.Stage.Open(o + '/car_model.usdc'); top = s.GetDefaultPrim().GetPath(); mats = {p.GetName(): p for p in s.Traverse() if p.GetTypeName() == 'Material'}
par = next(iter(mats.values())).GetParent().GetPath(); L = Sdf.Layer.CreateNew(o + '/car.usda') if not os.path.exists(o + '/car.usda') else Sdf.Layer.FindOrOpen(o + '/car.usda'); L.Clear(); L.subLayerPaths.append('./car_model.usdc'); r = Usd.Stage.Open(L); r.SetDefaultPrim(r.GetPrimAtPath(top))
from pxr import UsdGeom; UsdGeom.SetStageUpAxis(r, UsdGeom.GetStageUpAxis(s)); UsdGeom.SetStageMetersPerUnit(r, UsdGeom.GetStageMetersPerUnit(s))
def lib(n, d, ro=.521, cc=0.):
    m = UsdShade.Material.Define(r, par.AppendChild(n)); h = UsdShade.Shader.Define(r, m.GetPath().AppendChild('previewShader')); h.CreateIdAttr('UsdPreviewSurface'); T = Sdf.ValueTypeNames
    for k, t, v in (('diffuseColor', T.Color3f, Gf.Vec3f(*d)), ('roughness', T.Float, ro), ('metallic', T.Float, 0), ('clearcoat', T.Float, cc), ('ior', T.Float, 4), ('opacity', T.Float, 1)): h.CreateInput(k, t).Set(v)
    m.CreateSurfaceOutput().ConnectToSource(h.ConnectableAPI(), 'surface'); return m
g = (.012,) * 3
for n, d, ro, cc in [('M_WHAoxox_Lacquer_PolarWhiteSol', (.8235,) * 3, .521, 0), ('M_RDBoxox_Lacquer_SunsetRedMet', (.32, .004, .006), .521, 0), ('M_BLUoxox_Lacquer_DeepBlueMet', (.004, .02, .12), .521, 0), ('M_BLKoAB220ox_Plastic_NightBlack', g, .521, 0), ('M_BLKoxoNN1NT04_Cloth_NightBlackWov', (.94,) * 3, .47, 0), ('M_BRNoAB01NoNN1_Leatherette_CognacBrown', (.18, .07, .03), .56, 0), ('M_BLKoxox_Carpet_NightBlackSue', g, .7, 0)]: lib(n, d, ro, cc)
slot = {'paint': 'E_xoxox_Carbody_Lacquer_Trimcolor', 'pad': 'I_xoxox_CrashPadMid_Trim_Trimcolor', 'seat': 'I_xoxox_SeatSoftF_Trim_Trimcolor', 'head': 'I_xoxox_Headlining_Trim_Trimcolor'}
looks = {'WHA': {'paint': 'M_WHAoxox_Lacquer_PolarWhiteSol'}, 'RDB': {'paint': 'M_RDBoxox_Lacquer_SunsetRedMet'}, 'BLU': {'paint': 'M_BLUoxox_Lacquer_DeepBlueMet'}, 'BLK': {'pad': 'M_BLKoAB220ox_Plastic_NightBlack', 'seat': 'M_BLKoxoNN1NT04_Cloth_NightBlackWov', 'head': 'M_BLKoxox_Carpet_NightBlackSue'}, 'BRN': {'seat': 'M_BRNoAB01NoNN1_Leatherette_CognacBrown', 'pad': 'M_BLKoAB220ox_Plastic_NightBlack', 'head': 'M_BLKoxox_Carpet_NightBlackSue'}}
root = r.GetPrimAtPath(top)
for n, w in looks.items():
    v = root.GetVariantSets().AddVariantSet(n)
    for q in ('on', 'off'): v.AddVariant(q)
    v.SetVariantSelection('on')
    with v.GetVariantEditContext():
        for k, m in w.items(): r.OverridePrim(par.AppendChild(slot[k])).GetReferences().AddInternalReference(par.AppendChild(m))
L.Save(); T = o + '/materials/textures/'; S = 512; y, x = np.mgrid[0:S, 0:S] / S; rng = np.random.default_rng(1)
def nro(name, h, depth, rough, packed):  # RG direction, B roughness when packed
    gx = np.roll(h, -1, 1) - np.roll(h, 1, 1); gy = np.roll(h, -1, 0) - np.roll(h, 1, 0); n = np.stack([-gx * depth, -gy * depth, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); a = n * .5 + .5
    if packed: a[..., 2] = rough
    iio.imwrite(T + name, (a * 255).round().astype(np.uint8))
wv = np.abs(np.sin(x * np.pi * 40)) * ((np.floor(x * 40) + np.floor(y * 40)) % 2) + np.abs(np.sin(y * np.pi * 40)) * ((np.floor(x * 40) + np.floor(y * 40) + 1) % 2)
k = np.fft.fftfreq(S) * S; f = np.exp(-((np.hypot(*np.meshgrid(k, k)) - 40) / 14) ** 2); gr = np.real(np.fft.ifft2(np.fft.fft2(rng.normal(size=(S, S))) * f)); gr = np.clip(gr / gr.std() * .25 + .5, 0, 1)
nro('ABC_xoAB220ox_Plastic_Basic_nro.png', gr, 3, .45 + .2 * gr, True); nro('ABC_xoAB01Nox_Leatherette_Basic_nro.png', gr ** 2, 4, .5 + .1 * gr, True); nro('ABC_xoWOVox_Cloth_Basic_nro.png', wv, 2.5, .8 + .1 * wv, True); nro('ABC_xoxox_Cloth_Suede_nro.png', rng.random((S, S)), .5, None, False)
print(open(o + '/car.usda').read()[:900])
