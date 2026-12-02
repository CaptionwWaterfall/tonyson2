"""Reuse illustrations from the user's local Summoner Wars TTS mod cache."""
from pathlib import Path
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path("/Users/bytedance/Desktop/Workspace/召唤师战争/game/art")
DEST = ROOT / "web/sanctuary/assets"
MAPPING = {
    "spear": "guard", "bow": "archer",
    "horse": "c802", "wing": "c1403",
    "blade": "van", "armor": "c605", "boots": "charger", "scope": "c404",
    "wall": "c1008", "tower": "c4700", "camp": "gate", "trap": "c805",
    "bolt": "archer", "heal": "hel", "march": "charger", "volley": "c607",
    "wind": "c1400", "repair": "gate10", "well": "gate", "grass": "c10500", "road": "c802",
    "ridge": "c1407", "mud": "c4300", "wedge": "c1001", "lance": "c802",
    "phalanx": "c605", "battery": "c404", "storm": "c1400", "escort": "c11700",
}
manifest = {}
for card, original in MAPPING.items():
    source = SOURCE / "hd" / f"{original}.webp"
    if not source.exists():
        source = SOURCE / f"{original}.webp"
    image = Image.open(source).convert("RGB")
    w, h = image.size
    # Right-hand illustration only. Remove the original rule and stat panels.
    box = (0.59, 0.055, 0.975, 0.79)
    if original in {"gate", "gate10"}:
        box = (0.45, 0.18, 0.96, 0.84)
    art = image.crop(tuple(round(v * size) for v, size in zip(box, (w, h, w, h))))
    art.thumbnail((520, 560), Image.Resampling.LANCZOS)
    name = f"formation_{card}.webp"
    art.save(DEST / name, quality=91, method=6)
    manifest[card] = {"asset": name, "source": str(source), "crop": list(box)}
forest = Path("/Users/bytedance/Desktop/Workspace/深入密林/鼠后围猎 2/assets")
for card, name in {"spear": "warden.png", "bow": "ranger.png", "blade": "blade.png",
                   "armor": "warden.png", "heal": "priest.png", "grass": "forest.jpg"}.items():
    source = forest / name
    image = Image.open(source).convert("RGB")
    image.thumbnail((520, 560), Image.Resampling.LANCZOS)
    asset = f"formation_{card}.webp"
    image.save(DEST / asset, quality=91, method=6)
    manifest[card] = {"asset": asset, "source": str(source)}
for name in ("battlefield", "back"):
    source = SOURCE / f"{name}.webp"
    if source.exists():
        image = Image.open(source).convert("RGB")
        image.save(DEST / f"formation_{name}.webp", quality=90, method=6)
        manifest[name] = {"asset": f"formation_{name}.webp", "source": str(source)}
(ROOT / "web/sanctuary/formation-art.json").write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
)
print(f"Imported {len(manifest)} local mod assets")
