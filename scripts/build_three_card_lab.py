"""Assemble the editable tester sources into the standalone HTML entry point."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / "web" / "three-card-lab"
html = (source / "index.template.html").read_text()
for marker, filename in [
    ("LAB_STYLE", "style.css"), ("LAB_RULES", "rules.js"),
    ("LAB_AI", "ai.js"), ("LAB_APP", "app.js"),
]:
    token = f"/* {marker} */"
    if html.count(token) != 1:
        raise ValueError(f"Expected one {marker} placeholder")
    html = html.replace(token, (source / filename).read_text())
target = root / "三卡对战测试器.html"
target.write_text(html)
print(target)
