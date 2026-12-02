"""Convert models/car.obj (Blender export) into the game's geometry template.

OBJ space from Blender's exporter: x = forward, y = up, z = lateral — which is
exactly the game's geometry space, so positions and normals copy straight over.
Output: models/car_template.js with a CAR_TEMPLATE const (pos/norm/idx/mat).
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
OBJ = os.path.join(HERE, "car.obj")
OUT = os.path.join(HERE, "car_template.js")

verts, norms, faces = [], [], []
mats, mat_index = [], {}
cur_mat = None

with open(OBJ) as fh:
    for line in fh:
        if line.startswith("v "):
            p = line.split()
            verts.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("vn "):
            p = line.split()
            norms.append((float(p[1]), float(p[2]), float(p[3])))
        elif line.startswith("usemtl "):
            cur_mat = line.split(None, 1)[1].strip()
            if cur_mat not in mat_index:
                mat_index[cur_mat] = len(mats)
                mats.append(cur_mat)
        elif line.startswith("f "):
            idx = []
            for tok in line.split()[1:]:
                parts = tok.split("/")
                vi = int(parts[0])
                ni = int(parts[2]) if len(parts) > 2 and parts[2] else None
                idx.append((vi - 1 if vi > 0 else len(verts) + vi,
                            ni - 1 if ni and ni > 0 else (len(norms) + ni if ni else None)))
            # triangulate as a fan (export is already triangulated; this is a no-op then)
            for k in range(1, len(idx) - 1):
                faces.append((idx[0], idx[k], idx[k + 1], mat_index.get(cur_mat, 0)))

pos, norm, mat, indices = [], [], [], []
for (a, b, c, m) in faces:
    for (vi, ni) in (a, b, c):
        indices.append(len(pos) // 3)
        pos.extend(verts[vi])
        n = norms[ni] if ni is not None and 0 <= ni < len(norms) else (0.0, 1.0, 0.0)
        norm.extend(n)
        mat.append(m)

def r3(arr):
    return [round(v, 3) for v in arr]

tmpl = {"pos": r3(pos), "norm": r3(norm), "idx": indices, "mat": mat, "mats": mats}
with open(OUT, "w") as fh:
    fh.write("const CAR_TEMPLATE = ")
    json.dump(tmpl, fh, separators=(",", ":"))
    fh.write(";\n")

xs = pos[0::3]; ys = pos[1::3]; zs = pos[2::3]
print("CAR_TEMPLATE_OK", OUT)
print("verts:", len(pos) // 3, "tris:", len(indices) // 3, "materials:", mats)
print("bbox x[%.1f, %.1f] y[%.1f, %.1f] z[%.1f, %.1f]" %
      (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs)))
print("size KB:", round(os.path.getsize(OUT) / 1024, 1))
