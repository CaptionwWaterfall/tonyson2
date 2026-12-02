"""Convert the Three.js example horse GLB into an embedded geometry payload.

This is a build-time conversion, not an additional runtime rendering library.
The source is the horse from Three.js examples (ROME / ro.me).
"""
import json
import struct
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path("/tmp/island-sanctuary-build/horse.glb")


def convert():
    raw = SOURCE.read_bytes()
    length, kind = struct.unpack_from("<II", raw, 12)
    assert kind == 0x4E4F534A
    data = json.loads(raw[20:20 + length])
    binary_start = 20 + length + 8
    primitive = data["meshes"][0]["primitives"][0]

    def accessor(index):
        a = data["accessors"][index]
        view = data["bufferViews"][a["bufferView"]]
        offset = binary_start + view.get("byteOffset", 0) + a.get("byteOffset", 0)
        lanes = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[a["type"]]
        fmt = {5126: "f", 5123: "H"}[a["componentType"]]
        size = struct.calcsize(fmt) * lanes
        stride = view.get("byteStride", size)
        values = [value for row in range(a["count"])
                  for value in struct.unpack_from("<" + fmt * lanes, raw, offset + row * stride)]
        return [round(x, 5) for x in values] if fmt == "f" else list(values)

    result = {
        "position": accessor(primitive["attributes"]["POSITION"]),
        "color": accessor(primitive["attributes"]["COLOR_0"]),
        "index": accessor(primitive["indices"]),
        "morphs": [accessor(target["POSITION"]) for target in primitive["targets"]],
    }
    # Weld exporter seams, then apply the same Loop subdivision stencil to
    # the rest pose, colours and every morph delta. Animation stays coherent.
    positions = np.asarray(result["position"]).reshape(-1, 3)
    unique, inverse, selected = {}, [], []
    for index, point in enumerate(positions):
        key = tuple(np.round(point, 3))
        if key not in unique:
            unique[key] = len(selected)
            selected.append(index)
        inverse.append(unique[key])
    faces = np.asarray(inverse)[np.asarray(result["index"]).reshape(-1, 3)]
    channels = np.concatenate([positions, np.asarray(result["color"]).reshape(-1, 3)] +
                              [np.asarray(m).reshape(-1, 3) for m in result["morphs"]], axis=1)[selected]
    for _ in range(2):
        edges, neighbours = {}, [set() for _ in channels]
        for a, b, c in faces:
            for i, j, opposite in [(a, b, c), (b, c, a), (c, a, b)]:
                key = tuple(sorted((int(i), int(j))))
                edges.setdefault(key, []).append(opposite)
                neighbours[i].add(j)
                neighbours[j].add(i)
        boundary = [set() for _ in channels]
        for (a, b), opposite in edges.items():
            if len(opposite) == 1:
                boundary[a].add(b)
                boundary[b].add(a)
        values = []
        for i, adjacent in enumerate(neighbours):
            if len(boundary[i]) == 2:
                values.append(channels[i] * .75 + channels[list(boundary[i])].sum(axis=0) * .125)
            elif adjacent:
                n = len(adjacent)
                beta = 3 / 16 if n == 3 else 3 / (8 * n)
                values.append(channels[i] * (1 - n * beta) + channels[list(adjacent)].sum(axis=0) * beta)
            else:
                values.append(channels[i])
        edge_index = {}
        for (a, b), opposite in edges.items():
            edge_index[(a, b)] = len(values)
            if len(opposite) == 2:
                values.append((channels[a] + channels[b]) * .375 + channels[opposite].sum(axis=0) * .125)
            else:
                values.append((channels[a] + channels[b]) * .5)
        next_faces = []
        for a, b, c in faces:
            ab, bc, ca = [edge_index[tuple(sorted((int(i), int(j))))] for i, j in [(a, b), (b, c), (c, a)]]
            next_faces.extend([(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)])
        channels, faces = np.asarray(values), np.asarray(next_faces)
    result = {
        "position": np.round(channels[:, :3], 4).flatten().tolist(),
        "color": np.round(channels[:, 3:6], 4).flatten().tolist(),
        "index": faces.flatten().tolist(),
        "morphs": [np.round(channels[:, 6+i*3:9+i*3], 4).flatten().tolist() for i in range(15)],
    }
    out = ROOT / "web/sanctuary/assets/horse.mesh.json"
    out.write_text(json.dumps(result, separators=(",", ":")))
    print(out, out.stat().st_size)


if __name__ == "__main__":
    convert()
