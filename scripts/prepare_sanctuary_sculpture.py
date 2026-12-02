"""Extract and quantize the Stanford dragon geometry for the offline demo."""
from pathlib import Path
import base64
import json
import struct
import numpy as np
import argparse

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--name", choices=["dragon", "head"], default="dragon")
args = parser.parse_args()
raw = (ROOT / f".cache/sanctuary-assets/{args.name}.glb").read_bytes()
length = struct.unpack_from("<I", raw, 12)[0]
data = json.loads(raw[20:20 + length])
binary_start = 28 + length
primitive = data["meshes"][1 if args.name == "dragon" else 0]["primitives"][0]


def get(index):
    a = data["accessors"][index]
    v = data["bufferViews"][a["bufferView"]]
    lanes = {"VEC3": 3, "VEC2": 2, "SCALAR": 1}[a["type"]]
    dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
    offset = binary_start + v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(raw, dtype=dtype, count=a["count"] * lanes, offset=offset).reshape(-1, lanes)


p = get(primitive["attributes"]["POSITION"])
n = get(primitive["attributes"]["NORMAL"])
idx = get(primitive["indices"])
if args.name == "head":
    # Remove shoulders while preserving the scanned jaw and neck.
    triangles = idx.reshape(-1, 3)
    idx = triangles[(p[triangles, 1] > -1.48).all(axis=1)].reshape(-1, 1)
minimum, maximum = p.min(axis=0), p.max(axis=0)
span = maximum - minimum
packed = np.rint((p - minimum) / np.maximum(span, .00001) * 65535).astype("<u2")
result = {
    "minimum": minimum.tolist(), "span": span.tolist(),
    "position": base64.b64encode(packed.tobytes()).decode(),
    "normal": base64.b64encode(np.rint(n * 127).astype("i1").tobytes()).decode(),
    "index": base64.b64encode(idx.astype("<u4").tobytes()).decode(),
}
if args.name == "head" and "TEXCOORD_0" in primitive["attributes"]:
    uv = np.rint(np.clip(get(primitive["attributes"]["TEXCOORD_0"]), 0, 1) * 65535).astype("<u2")
    result["uv"] = base64.b64encode(uv.tobytes()).decode()
    from urllib.request import urlopen
    from PIL import Image, ImageEnhance, ImageFilter
    for source, name in [("Map-COL.jpg", "face_color"), ("Infinite-Level_02_Tangent_SmoothUV.jpg", "face_normal")]:
        cache = ROOT / ".cache/sanctuary-assets" / source
        if not cache.exists():
            with urlopen(f"https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/models/gltf/LeePerrySmith/{source}", timeout=30) as response:
                cache.write_bytes(response.read())
        image = Image.open(cache).convert("RGB")
        image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
        if name == "face_color":
            image = ImageEnhance.Color(image).enhance(.72)
        image.save(ROOT / f"web/sanctuary/assets/{name}.jpg", quality=94)
out = ROOT / f"web/sanctuary/assets/{args.name}.mesh.json"
out.write_text(json.dumps(result, separators=(",", ":")))
print(out, out.stat().st_size)
