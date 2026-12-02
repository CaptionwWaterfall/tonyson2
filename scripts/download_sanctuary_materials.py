"""Fetch CC0 game-surface PBR assets, and make an offline texture set."""
from pathlib import Path
from urllib.request import urlopen, Request
from zipfile import ZipFile
from io import BytesIO
from PIL import Image, ImageEnhance
import json

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/sanctuary/assets"
CACHE = ROOT / ".cache/sanctuary-assets"
SOURCES = [("rock", "Rock030"), ("paving", "PavingStones149"), ("earth", "Ground037"), ("limestone", "Tiles143")]


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, source in SOURCES:
        url = f"https://ambientcg.com/get?file={source}_1K-JPG.zip"
        archive = CACHE / f"{source}.zip"
        if not archive.exists():
            request = Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urlopen(request, timeout=60) as response:
                archive.write_bytes(response.read())
        with ZipFile(archive) as z:
            print(source, z.namelist(), flush=True)
            for kind, suffix in [("Color", "color"), ("NormalGL", "normal"), ("Roughness", "rough"), ("AmbientOcclusion", "ao")]:
                candidates = [f for f in z.namelist() if f"_{kind}." in f]
                if not candidates:
                    continue
                im = Image.open(BytesIO(z.read(candidates[0]))).convert("RGB")
                if name == "paving" and kind == "Color":
                    im = ImageEnhance.Color(im).enhance(.3)
                im.save(OUT / f"{name}_{suffix}.jpg", quality=93)
        metadata = {
            "name": source, "source": f"https://ambientcg.com/a/{source}",
            "download": url, "license": "CC0 1.0",
            "usage": "Embedded PBR material maps for Three.js geometry",
        }
        (OUT / f"{name}.source.json").write_text(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()
