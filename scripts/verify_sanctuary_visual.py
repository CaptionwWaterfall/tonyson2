"""Repeatable browser verification using real UI input and read-only diagnostics."""
import argparse
import json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--tag", default="current")
parser.add_argument("--width", type=int, default=1600)
parser.add_argument("--height", type=int, default=1000)
parser.add_argument("--file", action="store_true")
args = parser.parse_args()
out = ROOT / "artifacts/sanctuary" / args.tag
out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True,
    )
    page = browser.new_page(viewport={"width": args.width, "height": args.height}, device_scale_factor=1)
    errors, console_errors, network = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: console_errors.append(message.text) if message.type == "error" else None)
    page.on("request", lambda request: network.append(request.url) if request.url.startswith("http") else None)
    filename = "群岛战记-雾汐圣庭.html"
    url = (ROOT / filename).as_uri() if args.file else "http://127.0.0.1:8765/" + quote(filename)
    page.goto(url)
    page.locator("#loading").wait_for(state="hidden", timeout=30000)
    page.screenshot(path=str(out / "intro.png"))
    page.locator("#start").click()
    page.wait_for_function("Math.abs(Sanctuary.worldInfo.target[2]-Sanctuary.worldInfo.desiredTarget[2])<.02")
    page.screenshot(path=str(out / "battle.png"))
    page.locator('[data-card="1"]').click()
    expect(page.locator("#energy")).to_have_text("1")
    expect(page.locator("#end-turn")).to_be_enabled()
    page.locator('[data-card="0"]').click()
    target = page.evaluate("Sanctuary.projectTile(7,13,.1)")
    page.locator("#world").click(position={"x": target["x"], "y": target["y"]})
    page.wait_for_function("Sanctuary.state.units[0].z===13")
    expect(page.locator("#end-turn")).to_be_enabled()
    page.screenshot(path=str(out / "movement.png"))
    page.keyboard.press("c")
    page.wait_for_function("Math.hypot(...Sanctuary.worldInfo.camera.map((x,i)=>x-Sanctuary.worldInfo.target[i]))<9.02")
    page.locator("#btn-photo").click()
    page.screenshot(path=str(out / "closeup.png"))
    result = {
        "errors": errors, "console_errors": console_errors,
        "metrics": page.evaluate("Sanctuary.metrics"),
        "world": page.evaluate("Sanctuary.worldInfo"),
        "requests": network, "screenshots": str(out),
        "ground_audit": page.evaluate("Sanctuary.auditGround()"),
    }
    (out / "verification.json").write_text(json.dumps(result, ensure_ascii=False, indent=2))
    print(json.dumps(result, ensure_ascii=False))
    browser.close()
    assert not errors and not console_errors, "Browser errors encountered"
    assert not result["ground_audit"]["issues"], "Walkable surface obstructed"
    if args.file:
        assert not network, "Standalone HTML made a network request"
