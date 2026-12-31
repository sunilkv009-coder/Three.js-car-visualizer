# blender -b -P tests/make_fbx.py -- concept.glb outdir : a DeltaGen-like FBX (cm, Phong) plus .var / .pos / .tml written to the documented layout
import bpy, sys, os
src, out = sys.argv[sys.argv.index('--') + 1:]; os.makedirs(out, exist_ok=True); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
D = bpy.data.objects; keep = {o.name: o for o in D}
for m in bpy.data.materials: m.name = {'Paint 1 Carmine': 'Lack_Karosserie_Rot', 'Paint 1 Graphite': 'Lack_Karosserie_Grau', 'Glass': 'Glas_Scheiben', 'Tireside': 'Reifen_Flanke', 'Tiretread': 'Reifen_Profil', 'Rim2': 'Felge_Chrom', 'Rim1': 'Felge_Schwarz_Glanz'}.get(m.name, m.name)
# a switch node with two spoiler children
def empty(n, p=None): o = bpy.data.objects.new(n, None); bpy.context.scene.collection.objects.link(o); o.parent = p; return o
body = D['BodyUnderside']; sw = empty('SW Spoiler', body); bpy.context.view_layer.update(); sw.matrix_world = __import__('mathutils').Matrix.Identity(4); bpy.context.view_layer.update()
def box(n, parent, mat, lo, hi):
    P = [(x, y, z) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]; m = bpy.data.meshes.new(n); m.from_pydata(P, [], [(0,1,3,2), (4,6,7,5), (0,4,5,1), (2,3,7,6), (0,2,6,4), (1,5,7,3)]); m.materials.append(bpy.data.materials[mat]); o = bpy.data.objects.new(n, m); bpy.context.scene.collection.objects.link(o); o.parent = parent; return o
R = 'Lack_Karosserie_Rot'; box('Spoiler Sport', sw, R, (-.78, 1.62, .98), (.78, 1.92, 1.0)); g = box('Spoiler GT', sw, R, (-.92, 1.6, 1.24), (.92, 1.96, 1.27))
for s in (-1, 1): box('GT Stuetze ' + ('L' if s < 0 else 'R'), g, 'Mechanical', (s*.5-.015, 1.68, .86), (s*.5+.015, 1.9, 1.25))
lib = box('Material_Library', None, 'Lack_Karosserie_Grau', (0, 0, 0), (.001, .001, .001))
os.makedirs(out + '/textures', exist_ok=True)
for im in bpy.data.images:
    if im.size[0]: im.filepath_raw = f'{out}/textures/{im.name}.png'; im.file_format = 'PNG'; im.save()
bpy.ops.export_scene.fbx(filepath=out + '/ConceptCar.fbx', use_selection=False, apply_unit_scale=True, path_mode='RELATIVE', embed_textures=False, bake_anim=False, axis_forward='-Z', axis_up='Y', add_leaf_bones=False)
paint = [o.name for o in D if o.type == 'MESH' and any(s.material and s.material.name == 'Lack_Karosserie_Rot' for s in o.material_slots) and not o.name.startswith('Spoiler')]
print('PAINT', paint)
def switch(name, proto, targets, props, variants, extra=''): # targets: names; props: [(target index, property)]; variants: [(name,id,[data])]
    t = ''.join(f'<TargetDescription><TargetID>{i+1}</TargetID><prototypeId>SCENE_OBJECT</prototypeId><name>{n}</name></TargetDescription>' for i, n in enumerate(targets)) + ''.join(f'<TargetList><Target><TargetID>{i+1}</TargetID><PropertyID>{p}</PropertyID></Target></TargetList>' for i, p in props)
    v = ''.join(f'<Variant><Name>{n}</Name><VariantID>{i}</VariantID><Values>' + ''.join(f'<Value><Data>{d}</Data><Enabled>1</Enabled></Value>' for d in ds) + '</Values></Variant>' for n, i, ds in variants)
    return f'<VariantSwitch><Name>{name}</Name><PrototypeID>{proto}</PrototypeID><TargetLists>{t}</TargetLists><VariantList><Variants>{v}</Variants></VariantList></VariantSwitch>'
wl = ['WheelFrontLBrakePad', 'WheelFrontRBrakePad', 'WheelRearLBrakePad', 'WheelRearRBrakePad']; e = lambda x, y, z: f'<Euler><x>{x}</x><y>{y}</y><z>{z}</z></Euler>'; c = lambda x, y, z: f'<x>{x}</x><y>{y}</y><z>{z}</z>'; V = 'P:VISIBILITY_FLAG'
open(out + '/ConceptCar.var', 'w').write('<?xml version="1.0" encoding="UTF-8"?><Product><ProductAspects><AspectContainer><Aspect Type="VariantSwitch">' + ''.join([
  switch('Spoiler', 'LINKED_SWITCH_OBJECT_VARIANT_ID', ['SW Spoiler'], [(0, 'P:ACTIVE_CHILD')], [('Ohne', 10, [9]), ('Sport', 11, [0]), ('GT', 12, [1])]),
  switch('Brake calipers', 'GEOMETRY_VARIANT', wl, [(i, V) for i in range(4)], [('Visible', 20, [1, 1, 1, 1]), ('Hidden', 21, [0, 0, 0, 0])]),
  switch('Bonnet', 'INDIVIDUAL_SCENE_OBJECT_VARIANT_ID', ['BodyHood'], [(0, 'P:ROTATION')], [('Closed', 30, [e(0, 0, 0)]), ('Open', 31, [e(.55, 0, 0)])]),
  switch('Camera', 'CAMERA_VARIANT_ID', ['Cam'], [(0, 'P:MODEL_TRANSLATION'), (0, 'P:MODEL_ROTATION')], [('Front', 40, [c(5, -14, 2.4), e(1.4, 0, .4)]), ('Top', 41, [c(4, -9, 12), e(.6, 0, .4)])]),
  switch('Trim line', 'PACKAGE_VARIANT', ['Spoiler', 'Brake calipers'], [(0, 'P:VARIANT_ID'), (1, 'P:VARIANT_ID')], [('Base', 50, [10, 20]), ('Track', 51, [12, 20])])]) + '</Aspect></AspectContainer></ProductAspects></Product>')
act = lambda t, a, v: f'<action type="{t}"><actor>{a}</actor><value>{v}</value></action>'
open(out + '/ConceptCar.pos', 'w').write('<?xml version="1.0"?><stateMachine><stateEngine name="Aussenfarbe">' + ''.join(f'<actionList name="{n}">' + ''.join(act('appearance', p, m) for p in paint) + '</actionList>' for n, m in [('Rot', 'Lack_Karosserie_Rot'), ('Grau', 'Lack_Karosserie_Grau')]) + '</stateEngine></stateMachine>')
q = lambda n, a: f'<Animation Type="SceneObjectAnimationContainer" Delay="0"><TargetResolver><Target><name>{n}</name></Target></TargetResolver><Animation Type="SceneObjectEulerAnimation" Delay="0"><AnimationFunction><Interpolator Role="Base" Type="Linear"><InterpolationCurve><ControlVertices><Positions>0 0 0 0; {a[0]} {a[1]} {a[2]} 0</Positions></ControlVertices></InterpolationCurve></Interpolator><Interpolator Role="TimeAdjustment" Type="Linear"><InterpolationCurve><ControlVertices><Positions>0 0 0; 30 30 0</Positions></ControlVertices></InterpolationCurve></Interpolator></AnimationFunction></Animation></Animation>'
open(out + '/ConceptCar.tml', 'w').write('<?xml version="1.0"?><Product><ProductAspects><AspectContainer><Aspect Type="Animations"><FPS>25</FPS><Timeline Name="Doors">' + q('BodyDoorLColor1', (24, 0, -46)) + q('BodyDoorRColor1', (24, 0, 46)) + '</Timeline></Aspect></AspectContainer></ProductAspects></Product>')
