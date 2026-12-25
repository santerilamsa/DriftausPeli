"""Kevyt versio valmiista mallista vastustajille: sama rakenne ja luusto, vähemmän kolmioita.

blender -b -P tools/blender/lighten.py -- public/models/motocross.glb public/models/motocross-kevyt.glb 0.2
"""
import sys

import bpy

source, target, share = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source)
before = after = 0
for thing in [o for o in bpy.data.objects if o.type == "MESH"]:
    bpy.context.view_layer.objects.active = thing
    count = len(thing.data.polygons)
    before += count
    if count > 60:
        # Lasien ja saumojen kaksoiskärjet yhteen, muuten harvennus repii pinnan auki.
        weld = thing.modifiers.new("Weld", "WELD")
        weld.merge_threshold = 0.0002
        thin = thing.modifiers.new("Thin", "DECIMATE")
        thin.ratio = max(float(share), 40 / count)
        while thing.modifiers.find("Weld") > 0:
            bpy.ops.object.modifier_move_up(modifier="Weld")
        while thing.modifiers.find("Thin") > 1:
            bpy.ops.object.modifier_move_up(modifier="Thin")
        for name in ("Weld", "Thin"):
            bpy.ops.object.modifier_apply(modifier=name)
    after += len(thing.data.polygons)
print("KOLMIOITA", before, "->", after)
bpy.ops.export_scene.gltf(filepath=target, export_format="GLB", export_apply=False, export_animations=False, export_extras=False)
