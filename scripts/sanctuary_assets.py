"""Generate a selected demo asset through the required image endpoint."""
from pathlib import Path
import argparse
import json
import urllib.parse
import urllib.request
from PIL import Image
from io import BytesIO

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "web/sanctuary/assets"
PROMPTS = {
    "stone": ("Seamless tileable physically based material texture photograph, ancient weathered ivory limestone flagstones, subtle fine pores and small chips, pale warm gray beige, moss traces in fine joints, flat orthographic overhead view, evenly lit overcast diffuse light, no directional shadows, photorealistic architectural material scan, 4k detail, no text, no watermark", "square_hd"),
    "cliff": ("Seamless tileable material texture photograph of rugged coastal limestone cliff rock, weathered layered gray sandstone with pale warm beige sediment, fine cracks, delicate lichen and moss, flat frontal evenly lit diffuse overcast surface, photogrammetry PBR albedo texture scan, highly detailed, no objects, no text, no watermark", "square_hd"),
    "ground": ("Seamless tileable top down material texture photograph of lush wild moss and tiny grass on old woodland earth, dark olive and emerald green with scattered delicate tiny pale leaves and brown loam, natural irregular organic surface, evenly lit diffuse light, photogrammetry PBR albedo texture, no large plants, no directional shadows, no text, no watermark", "square_hd"),
    "lancer": ("Cinematic realistic fantasy game character portrait, beautiful adult woman age 27, long silver white hair blowing in wind, green eyes, elegant ivory and weathered silver plate armor, dark sage green cape, holding finely engraved long spear, shoulders and head composition, ruined coastal abbey and forest bokeh, warm golden hour rim lighting, lifelike facial anatomy, detailed brushed metal and cloth, painterly photorealism, premium fantasy RPG key art, natural dignified expression, no text, no watermark", "portrait_4_3"),
    "cavalry": ("Cinematic realistic fantasy game character portrait, beautiful adult woman knight age 28, auburn hair in loose braid, hazel eyes, worn steel armor over burgundy tunic, deep red cloak, hand on elegant sword hilt, shoulders and head composition, coastal forest abbey softly blurred background, warm golden hour rim lighting, lifelike facial anatomy, detailed metal leather and cloth, painterly photorealism, premium fantasy RPG key art, confident resolute expression, no text, no watermark", "portrait_4_3"),
    "engineer": ("Cinematic realistic fantasy game character portrait, beautiful adult woman engineer age 25, dark brown shoulder length hair, amber eyes, moss green linen and detailed brown leather armor with brass buckles, bronze mechanical crossbow and small satchel, shoulders and head composition, ruined forest abbey bokeh, warm soft sunlight, lifelike facial anatomy, painterly photorealism, premium fantasy RPG key art, calm thoughtful expression, no text, no watermark", "portrait_4_3"),
    "flying": ("Cinematic realistic fantasy game character portrait, beautiful adult woman sky knight age 26, flowing pale blue silver hair, violet eyes, elegant pale ivory and navy armor with silver filigree, white feather mantle, shoulders and head composition, turquoise sea and misty ancient abbey softly blurred, soft golden afternoon rim lighting, lifelike facial anatomy, painterly photorealism, premium fantasy RPG key art, serene expression, no text, no watermark", "portrait_4_3"),
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("name", choices=PROMPTS)
    args = parser.parse_args()
    prompt, size = PROMPTS[args.name]
    DEST.mkdir(parents=True, exist_ok=True)
    url = "https://copilot-cn.bytedance.net/api/ide/v1/text_to_image?" + urllib.parse.urlencode(
        {"prompt": prompt, "image_size": size})
    with urllib.request.urlopen(url, timeout=120) as response:
        data = response.read()
    img = Image.open(BytesIO(data)).convert("RGB")
    img.thumbnail((1024, 1024) if size == "square_hd" else (576, 768))
    out = DEST / f"{args.name}.jpg"
    img.save(out, quality=90, optimize=True)
    (DEST / f"{args.name}.source.json").write_text(json.dumps(
        {"prompt": prompt, "image_size": size, "source": url},
        ensure_ascii=False, indent=2))
    print(out, img.size, out.stat().st_size)


if __name__ == "__main__":
    main()
