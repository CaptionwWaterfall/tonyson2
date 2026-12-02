"""Exercise the old browser's actual migration download in an isolated context."""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001"
output = Path(sys.argv[2] if len(sys.argv) > 2 else "/tmp/island-browser-migration.json")
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        headless=True,
    )
    context = browser.new_context(accept_downloads=True)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.locator("#hand .card").first.wait_for()
    with page.expect_download() as downloaded:
        page.locator("#godot-migrate").click()
    downloaded.value.save_as(str(output))
    payload = json.loads(output.read_text())
    assert payload["format"] == "island-browser-v1"
    assert payload["expedition"]["version"] == 3
    assert len(payload["expedition"]["units"]) == 10
    assert len(payload["decorations"]) == 6
    assert not errors, errors
    browser.close()
print(f"Browser migration download verified: {output}")
