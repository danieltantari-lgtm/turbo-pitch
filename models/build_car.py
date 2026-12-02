"""Build the Turbo Pitch car in Blender and export it as OBJ.

Low-poly stylised car, modelled in game units (46 long, ~30 wide, ~16 tall).
Blender axes here: +X = car forward, +Y = left, +Z = up.
One object per material so the OBJ carries clean usemtl groups:
paint, glass, tyre, trim, light, tail.
Run: blender -b --python build_car.py
"""
import bpy
import math
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "car.obj")

# ---------- scene reset ----------
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)

MATS = {}
for name in ["paint", "glass", "tyre", "trim", "light", "tail"]:
    MATS[name] = bpy.data.materials.new(name=name)


def link_obj(name, mesh, mat):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(MATS[mat])
    return obj


def extrude_profile(name, profile, half_width, mat):
    """profile: list of (x, z) points forming a closed loop (car side view).
    Extrudes across Y between -half_width and +half_width."""
    n = len(profile)
    verts = []
    for y in (-half_width, half_width):
        for (x, z) in profile:
            verts.append((x, y, z))
    faces = []
    # caps (n-gons; triangulated at export)
    faces.append(tuple(range(n - 1, -1, -1)))                 # y = -half_width
    faces.append(tuple(range(n, 2 * n)))                      # y = +half_width
    # perimeter quads
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    return link_obj(name, mesh, mat)


def add_box(name, loc, dims, mat):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(MATS[mat])
    return obj


def add_cylinder(name, loc, radius, depth, mat):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=18, radius=radius, depth=depth,
        location=loc, rotation=(math.radians(90), 0, 0))  # axis along Y
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(MATS[mat])
    return obj


# ---------- body (paint): side profile, sloped nose, tapered tail ----------
body_profile = [
    (-23.0, 2.5), (23.0, 2.5), (23.0, 7.5), (18.0, 9.0),
    (10.0, 10.0), (-12.0, 10.5), (-20.0, 10.0), (-23.0, 9.0),
]
extrude_profile("Body", body_profile, 12.5, "paint")

# ---------- canopy (glass) ----------
canopy_profile = [
    (-11.0, 10.2), (8.0, 10.2), (4.5, 15.0), (-6.5, 15.2),
]
extrude_profile("Canopy", canopy_profile, 10.5, "glass")

# ---------- roof panel (paint) ----------
add_box("Roof", (-1.0, 0.0, 15.35), (11.0, 15.0, 0.9), "paint")

# ---------- spoiler (trim) ----------
add_box("SpoilerBlade", (-22.0, 0.0, 14.6), (4.0, 30.0, 1.6), "trim")
add_box("SpoilerStrutL", (-21.5, -8.0, 12.2), (2.5, 3.0, 3.6), "trim")
add_box("SpoilerStrutR", (-21.5, 8.0, 12.2), (2.5, 3.0, 3.6), "trim")

# ---------- splitter + side skirts (trim) ----------
add_box("Splitter", (21.0, 0.0, 2.2), (6.0, 24.0, 1.6), "trim")
add_box("SkirtL", (0.0, -12.6, 3.2), (30.0, 1.6, 2.6), "trim")
add_box("SkirtR", (0.0, 12.6, 3.2), (30.0, 1.6, 2.6), "trim")

# ---------- wheels (tyre) + hubs (trim) ----------
for sx in (14.5, -14.5):
    for sy in (12.8, -12.8):
        add_cylinder("Wheel", (sx, sy, 5.6), 5.6, 4.6, "tyre")
        add_cylinder("Hub", (sx, sy, 5.6), 2.6, 4.9, "trim")

# ---------- lights ----------
add_box("HeadlightL", (22.8, -6.5, 6.8), (1.8, 5.0, 3.0), "light")
add_box("HeadlightR", (22.8, 6.5, 6.8), (1.8, 5.0, 3.0), "light")
add_box("TailLight", (-23.2, 0.0, 7.5), (1.6, 17.0, 2.6), "tail")

# ---------- triangulate + export ----------
for obj in bpy.context.scene.objects:
    if obj.type == "MESH":
        mod = obj.modifiers.new(name="tri", type="TRIANGULATE")
        mod.quad_method = "BEAUTY"
bpy.ops.object.select_all(action="SELECT")
try:
    bpy.ops.wm.obj_export(filepath=OUT, apply_modifiers=True,
                          export_materials=True, path_mode="STRIP")
except TypeError:
    bpy.ops.wm.obj_export(filepath=OUT, apply_modifiers=True,
                          export_materials=True)

# ---------- report ----------
import bmesh
total_v = 0
for obj in bpy.context.scene.objects:
    if obj.type == "MESH":
        total_v += len(obj.data.vertices)
print("CAR_EXPORT_OK", OUT, "objects:", len(bpy.context.scene.objects),
      "verts(pre-triangulation):", total_v)
