# A production-weight test car with truly curved surfaces: Blender subdivides and smooths the concept car.  blender -b --python tests/make_smooth.py -- in.glb out.usdc levels
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]; bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0]); n = 0
for o in list(bpy.data.objects):
    if o.type != 'MESH': continue
    bpy.context.view_layer.objects.active = o; m = o.modifiers.new('w', 'WELD'); m.merge_threshold = 1e-5; e = o.modifiers.new('e', 'EDGE_SPLIT') if False else None
    s = o.modifiers.new('s', 'SUBSURF'); s.subdivision_type = 'CATMULL_CLARK'; s.levels = s.render_levels = int(a[2]); s.boundary_smooth = 'PRESERVE_CORNERS'
    for p in o.data.polygons: p.use_smooth = True
bpy.ops.wm.usd_export(filepath=a[1], export_materials=True, generate_preview_surface=True, export_textures_mode='NEW', evaluation_mode='RENDER', triangulate_meshes=True, export_animation=False, export_subdivision='TESSELLATE'); print('done')
