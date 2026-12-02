"""Pack the Three.js 托尼生2 card duel into one offline HTML."""
from pathlib import Path
import base64
import json
import re
from io import BytesIO

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "web" / "sanctuary"


def card_illustrations():
    """Use each commissioned card's own illustration throughout the duel."""
    directory = ROOT / "assets" / "card-art"
    prompts = directory / "GPT卡图提示词.md"
    if not prompts.exists():
        return {}
    ids = re.findall(r"^### \d+ · .+ — ([a-z0-9_]+)\s*$",
                     prompts.read_text(encoding="utf-8"), re.MULTILINE)
    result = {}
    missing = []
    for card in ids:
        path = next((directory / (card + suffix)
                     for suffix in (".jpg", ".png", ".webp")
                     if (directory / (card + suffix)).exists()), None)
        if path is None:
            missing.append(card)
            continue
        if path.stat().st_size == 176626:
            raise ValueError(f"Temporary generating image is not card art: {path}")
        with Image.open(path) as original:
            image = ImageOps.exif_transpose(original).convert("RGB")
            if min(image.size) < 512:
                raise ValueError(f"Card illustration is too small: {path}")
            image.thumbnail((900, 1200), Image.Resampling.LANCZOS)
            buffer = BytesIO()
            image.save(buffer, format="WEBP", quality=90, method=6)
        result["formation_" + card] = ("data:image/webp;base64,"
                                      + base64.b64encode(buffer.getvalue()).decode())
    print(f"Card illustrations: {len(result)}/{len(ids)}"
          + (f"; missing: {', '.join(missing)}" if missing else ""))
    return result


def build():
    assets = {}
    for path in sorted((SRC / "assets").glob("*")):
        if path.suffix == ".glb":
            assets[path.stem + "_GLB"] = base64.b64encode(path.read_bytes()).decode()
            continue
        if path.suffix == ".hdr":
            assets[path.stem + "HDR"] = base64.b64encode(path.read_bytes()).decode()
            continue
        if path.name.endswith(".mesh.json"):
            assets[path.name.removesuffix(".mesh.json")] = json.loads(path.read_text())
            continue
        if path.suffix.lower() not in {".jpg", ".png", ".webp", ".woff2"}:
            continue
        if path.stem.startswith("formation_tony_") and path.stat().st_size == 176626:
            continue  # The art service's temporary "generating" image is not an asset.
        mime = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
                ".woff2": "font/woff2"}[path.suffix.lower()]
        assets[path.stem] = f"data:{mime};base64," + base64.b64encode(path.read_bytes()).decode()
    three = (ROOT / "web/vendor/three.module.js").read_text()
    match = re.search(r"export \{([^}]+)\};?\s*$", three)
    if not match:
        raise ValueError("Unexpected Three.js bundle export format")
    exports = re.sub(r"(\w+)\s+as\s+(\w+)", r"\2: \1", match.group(1))
    three = three[:match.start()] + "\nreturn {" + exports + "};\n"
    formation = (SRC / "formation-index.html").read_text()
    formation = formation.replace("/*__STYLE__*/", (SRC / "formation-duel.css").read_text() + "\n" + (SRC / "formation-editor.css").read_text())
    formation = formation.replace("/*__CREDITS__*/", (SRC / "CREDITS.txt").read_text())
    formation_assets = {k: v for k, v in assets.items() if k.startswith("formation_")}
    for card, art in {"militia": "spear", "shortbow": "bow", "crossbow": "bow",
                      "heavy": "spear", "draw": "repair", "basebolt": "bolt"}.items():
        formation_assets["formation_" + card] = formation_assets["formation_" + art]
    formation_assets.update(card_illustrations())
    grassland = ROOT / "assets" / "backgrounds" / "fantasy-grassland.jpg"
    if grassland.exists():
        formation_assets["formation_background_grassland"] = (
            "data:image/jpeg;base64," + base64.b64encode(grassland.read_bytes()).decode())
    formation_code = ("const THREE=(()=>{\n" + three + "\n})();\nconst ASSETS=" + json.dumps(formation_assets) + ";\n"
                      + "\n".join((SRC / name).read_text() for name in
                          ["formation-rl-checkpoint.js", "formation-rules.js", "formation-storage.js", "formation-database.js", "formation-arena.js", "formation-audio.js", "formation-fx.js", "formation-app.js"]))
    formation = formation.replace("/*__BUNDLE__*/", formation_code.replace("</script", "<\\/script"))
    target = ROOT / "托尼生2.html"
    target.write_text(formation, encoding="utf-8")
    print(f"{target} ({target.stat().st_size / 1024 / 1024:.2f} MiB)")


if __name__ == "__main__":
    build()
