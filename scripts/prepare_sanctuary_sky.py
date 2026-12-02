"""Download the CC0 evening sky and Three.js' own RGBE decoder."""
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile
import json
import numpy as np
import OpenEXR

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache/sanctuary-assets"
ASSETS = ROOT / "web/sanctuary/assets"
source = "EveningSkyHDRI046B"
archive = CACHE / f"{source}_2K.zip"
url = f"https://ambientcg.com/get?file={archive.name}"
if not archive.exists():
    with urlopen(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as response:
        archive.write_bytes(response.read())
with ZipFile(archive) as z:
    print(z.namelist(), flush=True)
    candidates = [f for f in z.namelist() if f.lower().endswith(".hdr")]
    if candidates:
        (ASSETS / "sky.hdr").write_bytes(z.read(candidates[0]))
    else:
        candidates = [f for f in z.namelist() if f.lower().endswith(".exr")]
        if not candidates:
            raise RuntimeError("Source archive contains no HDR or EXR")
        exr = CACHE / candidates[0]
        exr.write_bytes(z.read(candidates[0]))
        channels = OpenEXR.File(str(exr)).channels()
        print("EXR channels:", [(k, v.pixels.shape) for k, v in channels.items()], flush=True)
        if "RGBA" in channels:
            rgb = channels["RGBA"].pixels[:, :, :3].astype(np.float32)
        elif "RGB" in channels:
            rgb = channels["RGB"].pixels.astype(np.float32)
        elif all(k in channels for k in ("R", "G", "B")):
            rgb = np.stack([channels[k].pixels for k in ("R", "G", "B")], axis=-1).astype(np.float32)
        else:
            raise RuntimeError("EXR has no RGB channels")
        rgb = np.maximum(np.nan_to_num(rgb, posinf=65000), 0)
        h, w, _ = rgb.shape
        peak = rgb.max(axis=2)
        mantissa, exponent = np.frexp(peak)
        scale = np.divide(mantissa * 256, peak, out=np.zeros_like(peak), where=peak > 1e-32)
        rgbe = np.zeros((h, w, 4), dtype=np.uint8)
        rgbe[:, :, :3] = np.minimum(255, rgb * scale[:, :, None]).astype(np.uint8)
        rgbe[:, :, 3] = np.where(peak > 1e-32, exponent + 128, 0).astype(np.uint8)
        result = bytearray(f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n".encode())
        for row in rgbe:
            result.extend((2, 2, w >> 8, w & 255))
            for channel in range(4):
                values = row[:, channel].tolist()
                i = 0
                while i < w:
                    run = 1
                    while i + run < w and run < 127 and values[i + run] == values[i]:
                        run += 1
                    if run >= 4:
                        result.extend((128 + run, values[i]))
                        i += run
                    else:
                        start = i
                        i += run
                        while i < w and i - start < 124:
                            if i + 3 < w and len(set(values[i:i + 4])) == 1:
                                break
                            i += 1
                        result.append(i - start)
                        result.extend(values[start:i])
        (ASSETS / "sky.hdr").write_bytes(result)
(ASSETS / "sky.source.json").write_text(json.dumps({
    "name": source, "source": f"https://ambientcg.com/a/{source}",
    "download": url, "license": "CC0 1.0",
    "usage": "Embedded HDR lighting and sky, Three.js RGBELoader",
}, indent=2))
loader = ROOT / "web/vendor/RGBELoader.js"
if not loader.exists():
    with urlopen("https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/jsm/loaders/RGBELoader.js", timeout=30) as response:
        loader.write_bytes(response.read())
print("Prepared sky:", (ASSETS / "sky.hdr").stat().st_size)
