"""
LectureLab holographic brain: an original, procedural Blender model.

Run (Blender 4.2+, free):
  blender -b -P design/blender/brain.py -- --out public/brand/brain.glb --render design/blender/renders

Builds two folded hemispheres with a central fissure, a cerebellum and a
subtle brain stem, as one light mesh (for the app's 3D map: the clickable
course nodes and links stay live in the app, never baked into this model),
then optionally renders a still and a short turntable loop with Fog Glow.
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = arg("--out", "brain.glb")
RENDER = arg("--render")
FRAMES = int(arg("--frames", "120"))
RES = int(arg("--res", "720"))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def tex(name, kind, **kw):
    t = bpy.data.textures.new(name, kind)
    for k, v in kw.items():
        setattr(t, k, v)
    return t

def displace(obj, texture, strength, mid=0.5, coords="LOCAL"):
    m = obj.modifiers.new("disp", "DISPLACE")
    m.texture = texture
    m.strength = strength
    m.mid_level = mid
    m.texture_coords = coords
    return m

def apply_all(obj):
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)

def ellipsoid(name, loc, scale, subdiv=5):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return o

# Gyri: creases from Voronoi F2-F1 noise, plus a soft large-scale lobe shape.
gyri = tex("gyri", "CLOUDS", noise_basis="VORONOI_F2_F1", noise_scale=0.13, noise_depth=2, contrast=1.9)
lobes = tex("lobes", "CLOUDS", noise_basis="BLENDER_ORIGINAL", noise_scale=0.75, noise_depth=0)

parts = []
for side in (-1, 1):
    h = ellipsoid(f"hemisphere_{'L' if side < 0 else 'R'}", (side * 0.36, 0, 0), (0.58, 1.0, 0.72), subdiv=7)
    # Flatten the inner (midline) face so the two halves leave a clean fissure.
    bm = bmesh.new(); bm.from_mesh(h.data)
    for v in bm.verts:
        inner = (v.co.x * side) < 0
        if inner:
            v.co.x *= 0.35
        # Slightly flatter underneath, fuller at the front (frontal lobe).
        if v.co.z < -0.25:
            v.co.z = -0.25 + (v.co.z + 0.25) * 0.55
        v.co.y *= 1.0 + 0.06 * max(0.0, v.co.y)
    bm.to_mesh(h.data); bm.free()
    displace(h, lobes, 0.05)
    displace(h, gyri, -0.11, mid=0.0)
    m = h.modifiers.new("smooth", "SMOOTH"); m.factor = 0.5; m.iterations = 1
    apply_all(h)
    parts.append(h)

# Cerebellum: tucked under the back, finer horizontal folds.
cb = ellipsoid("cerebellum", (0, -0.62, -0.42), (0.55, 0.32, 0.25), subdiv=5)
folds = tex("folds", "WOOD", wood_type="BANDNOISE", noise_basis_2="SIN", noise_scale=0.05, turbulence=2.0)
displace(cb, folds, -0.025, mid=0.0)
apply_all(cb)
parts.append(cb)

# Brain stem: a short, tapering column at the centre, going down.
bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.10, radius2=0.17, depth=0.62, location=(0, -0.22, -0.66))
stem = bpy.context.active_object; stem.name = "stem"
stem.rotation_euler = (math.radians(12), 0, 0)
bpy.ops.object.transform_apply(rotation=True)
bpy.ops.object.shade_smooth()
parts.append(stem)

# One object, light enough for the app (target ~50k triangles).
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
brain = bpy.context.active_object
brain.name = "LectureLabBrain"
dec = brain.modifiers.new("decimate", "DECIMATE")
tris = sum(len(p.vertices) - 2 for p in brain.data.polygons)
dec.ratio = min(1.0, int(arg("--tris", "60000")) / max(1, tris))
apply_all(brain)
bpy.ops.object.shade_smooth()
# Centre and size to 2 units across, front facing -Y.
bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
brain.location = (0, 0, 0)
d = max(brain.dimensions)
brain.scale = (2 / d,) * 3
bpy.ops.object.transform_apply(scale=True)

# Material: translucent electric blue with a glowing rim (glTF keeps colour, alpha and emission).
mat = bpy.data.materials.new("Hologram")
mat.use_nodes = True
mat.blend_method = "BLEND"
nt = mat.node_tree
bsdf = nt.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.10, 0.45, 1.0, 1)
bsdf.inputs["Alpha"].default_value = 0.28
bsdf.inputs["Roughness"].default_value = 0.35
bsdf.inputs["Emission Color"].default_value = (0.12, 0.55, 1.0, 1)
bsdf.inputs["Emission Strength"].default_value = 0.9
brain.data.materials.append(mat)

tri_count = sum(len(p.vertices) - 2 for p in brain.data.polygons)
print(f"[brain] triangles: {tri_count}")

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=False, export_apply=True, export_draco_mesh_compression_enable=False, export_materials="EXPORT")
print(f"[brain] wrote {OUT} ({os.path.getsize(OUT) // 1024} KB)")

if not RENDER:
    sys.exit(0)

# ---------------- Render: hologram look (Cycles CPU) + Fog Glow ----------------
os.makedirs(RENDER, exist_ok=True)
# Render material: Fresnel rim glow + faint body, plus a thin wire shell for the "lab hologram" feel.
rmat = bpy.data.materials.new("HoloRender")
rmat.use_nodes = True
n = rmat.node_tree.nodes; l = rmat.node_tree.links
for x in list(n): n.remove(x)
out = n.new("ShaderNodeOutputMaterial")
lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.22
ramp = n.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.25; ramp.color_ramp.elements[0].color = (0.0, 0.01, 0.04, 1)
ramp.color_ramp.elements[1].position = 0.98; ramp.color_ramp.elements[1].color = (0.05, 0.42, 1.0, 1)
mid = ramp.color_ramp.elements.new(0.75); mid.color = (0.02, 0.18, 0.75, 1)
em = n.new("ShaderNodeEmission"); em.inputs["Strength"].default_value = 2.4
tr = n.new("ShaderNodeBsdfTransparent")
mix = n.new("ShaderNodeMixShader")
l.new(lw.outputs["Facing"], ramp.inputs["Fac"])
l.new(ramp.outputs["Color"], em.inputs["Color"])
l.new(lw.outputs["Facing"], mix.inputs["Fac"])
l.new(tr.outputs[0], mix.inputs[1])
l.new(em.outputs[0], mix.inputs[2])
l.new(mix.outputs[0], out.inputs["Surface"])
brain.data.materials[0] = rmat

wire = brain.copy(); wire.data = brain.data.copy(); wire.name = "wire"
scene.collection.objects.link(wire)
dec2 = wire.modifiers.new("dec", "DECIMATE"); dec2.ratio = 0.025
wm = wire.modifiers.new("wire", "WIREFRAME"); wm.thickness = 0.0022; wm.use_replace = True
wmat = bpy.data.materials.new("Wire"); wmat.use_nodes = True
wn = wmat.node_tree.nodes; wl = wmat.node_tree.links
for x in list(wn): wn.remove(x)
wo = wn.new("ShaderNodeOutputMaterial"); we = wn.new("ShaderNodeEmission")
we.inputs["Color"].default_value = (0.2, 0.75, 1.0, 1); we.inputs["Strength"].default_value = 0.7
wl.new(we.outputs[0], wo.inputs["Surface"])
wire.data.materials.clear(); wire.data.materials.append(wmat)

# A few drifting "neurons": tiny glowing points around the brain.
import random
random.seed(7)
pm = bpy.data.materials.new("Spark"); pm.use_nodes = True
pn = pm.node_tree.nodes; pl = pm.node_tree.links
for x in list(pn): pn.remove(x)
po = pn.new("ShaderNodeOutputMaterial"); pe = pn.new("ShaderNodeEmission")
pe.inputs["Color"].default_value = (0.25, 0.8, 1.0, 1); pe.inputs["Strength"].default_value = 8
pl.new(pe.outputs[0], po.inputs["Surface"])
for i in range(70):
    r = random.uniform(1.25, 2.2); th = random.uniform(0, math.tau); ph = random.uniform(-0.6, 0.6)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(0.006, 0.016), location=(r * math.cos(th), r * math.sin(th), ph * 1.2), segments=8, ring_count=6)
    s = bpy.context.active_object; s.data.materials.append(pm)

world = bpy.data.worlds.new("Ink"); scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.002, 0.004, 0.012, 1)

cam_data = bpy.data.cameras.new("cam"); cam_data.lens = 50
cam = bpy.data.objects.new("cam", cam_data); scene.collection.objects.link(cam); scene.camera = cam
pivot = bpy.data.objects.new("pivot", None); scene.collection.objects.link(pivot)
cam.parent = pivot; cam.location = (4.6, 2.6, 1.2)
track = cam.constraints.new("TRACK_TO"); track.target = pivot; track.track_axis = "TRACK_NEGATIVE_Z"; track.up_axis = "UP_Y"
pivot.rotation_euler = (0, 0, 0); pivot.keyframe_insert("rotation_euler", frame=1)
pivot.rotation_euler = (0, 0, math.tau); pivot.keyframe_insert("rotation_euler", frame=FRAMES + 1)
for fc in pivot.animation_data.action.fcurves:
    for kp in fc.keyframe_points: kp.interpolation = "LINEAR"

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = int(arg("--samples", "24"))
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 2
scene.cycles.transparent_max_bounces = 12
scene.render.resolution_x = RES; scene.render.resolution_y = RES
scene.render.film_transparent = False
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "Medium High Contrast"
scene.frame_start = 1; scene.frame_end = FRAMES

# Compositor: Fog Glow for the soft holographic bloom.
scene.use_nodes = True
ct = scene.node_tree
for x in list(ct.nodes): ct.nodes.remove(x)
rl = ct.nodes.new("CompositorNodeRLayers")
glare = ct.nodes.new("CompositorNodeGlare"); glare.glare_type = "FOG_GLOW"; glare.quality = "HIGH"; glare.threshold = 0.45; glare.size = 9; glare.mix = 0.0
comp = ct.nodes.new("CompositorNodeComposite")
ct.links.new(rl.outputs["Image"], glare.inputs["Image"])
ct.links.new(glare.outputs["Image"], comp.inputs["Image"])

scene.render.image_settings.file_format = "PNG"
scene.frame_set(1)
scene.render.filepath = os.path.join(RENDER, "still.png")
bpy.ops.render.render(write_still=True)
print("[brain] rendered still")
if FRAMES > 1:
    scene.render.filepath = os.path.join(RENDER, "frames", "f_")
    bpy.ops.render.render(animation=True)
    print("[brain] rendered loop frames")
