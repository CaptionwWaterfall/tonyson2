"""Build a local standalone macOS development app using the bundled Godot engine."""
from pathlib import Path
import os
import plistlib
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / ".tools/Godot.app/Contents/MacOS/Godot"
APP = ROOT / "builds/群岛战记.app"


def main():
    if not ENGINE.is_file():
        raise SystemExit("Missing .tools/Godot.app; install the bundled Godot engine first.")
    cache = ROOT / "godot/.godot"
    if cache.is_symlink():
        cache.resolve().mkdir(parents=True, exist_ok=True)
    if not (cache / "imported").is_dir():
        subprocess.run([str(ENGINE), "--headless", "--editor", "--path",
                        str(ROOT / "godot"), "--import"], check=True)
    macos = APP / "Contents/MacOS"
    resources = APP / "Contents/Resources"
    macos.mkdir(parents=True, exist_ok=True)
    resources.mkdir(parents=True, exist_ok=True)
    subprocess.run([str(ENGINE), "--headless", "--path", str(ROOT / "godot"),
                    "--export-pack", "macOS", str(resources / "island.pck")], check=True)
    shutil.copy2(ENGINE, macos / "Godot")
    launcher = macos / "IslandExpedition"
    launcher.write_text(
        '#!/bin/bash\nset -e\n'
        'APP_CONTENTS="$(cd "$(dirname "$0")/.." && pwd)"\n'
        'exec "$APP_CONTENTS/MacOS/Godot" '
        '--main-pack "$APP_CONTENTS/Resources/island.pck" "$@"\n',
        encoding="utf-8",
    )
    os.chmod(launcher, 0o755)
    with (APP / "Contents/Info.plist").open("wb") as file:
        plistlib.dump({
            "CFBundleExecutable": "IslandExpedition",
            "CFBundleIdentifier": "com.island.expedition",
            "CFBundleName": "群岛战记",
            "CFBundleDisplayName": "群岛战记",
            "CFBundlePackageType": "APPL",
            "CFBundleShortVersionString": "1.0",
            "CFBundleVersion": "1",
            "NSHighResolutionCapable": True,
            "LSMinimumSystemVersion": "13.0",
            "LSApplicationCategoryType": "public.app-category.games",
        }, file)
    (resources / "本地构建说明.txt").write_text(
        "这是 Godot 原生游戏的本地开发构建，包含通用 Godot 编辑器引擎和独立 PCK。\n"
        "运行时直接启动游戏，无需 Python、网页服务或项目源目录。\n"
        "尚未做 Apple Developer ID 签名、公证与商店发行。\n"
        "素材：Kenney Scribble Dungeons (CC0)；字体：站酷快乐体 (SIL OFL)。\n"
        "Godot Engine: MIT，https://godotengine.org/license/\n", encoding="utf-8")
    (resources / "Godot-MIT-License.txt").write_text(
        "Copyright (c) 2007-present Juan Linietsky, Ariel Manzur.\n"
        "Copyright (c) 2014-present Godot Engine contributors.\n\n"
        "Permission is hereby granted, free of charge, to any person obtaining a copy "
        "of this software and associated documentation files (the \"Software\"), to deal "
        "in the Software without restriction, including without limitation the rights "
        "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies "
        "of the Software, and to permit persons to whom the Software is furnished to "
        "do so, subject to the following conditions:\n\n"
        "The above copyright notice and this permission notice shall be included in "
        "all copies or substantial portions of the Software.\n\n"
        "THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR "
        "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, "
        "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL "
        "THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER "
        "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, "
        "OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN "
        "THE SOFTWARE.\n", encoding="utf-8")
    print(APP)


if __name__ == "__main__":
    main()
