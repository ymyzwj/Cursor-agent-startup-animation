#!/usr/bin/env python3
"""把开机动画接到 Cursor Agents Window 的启动遮罩上。

目标是 3.32 这一代的 molten 渲染页。升级 Cursor 后需要再跑一次。
"""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MARKER = "grok-boot-overlay"
LINK = f'    <link rel="stylesheet" href="./grok-boot.css" /> <!-- {MARKER} -->\n'
SCRIPT = f'    <script src="./grok-boot.js"></script> <!-- {MARKER} -->\n'
SPLASH = f"""    <div id="boot-splash"> <!-- {MARKER} -->
      <div id="grok-boot"></div>
    </div>
"""
ORIGINAL_SPLASH = """    <div id="boot-splash">
      <img alt="" src="./assets/splash-logo-CbHWY-u0.png" />
    </div>
"""


def renderer_dir(app_dir: Path) -> Path:
    candidate = app_dir / "molten" / "dist" / "renderer"
    index = candidate / "index.html"
    if not index.is_file():
        raise SystemExit(f"没找到 Agents Window 页面：{index}")
    text = index.read_text(encoding="utf-8")
    if 'id="boot-splash"' not in text:
        raise SystemExit("这个版本的 Agents Window 没有 #boot-splash，遮罩接不进去")
    return candidate


def patch_html(index: Path) -> None:
    text = index.read_text(encoding="utf-8")
    if MARKER in text and 'id="grok-boot"' in text:
        return
    if "<title>Cursor</title>" not in text or "</body>" not in text:
        raise SystemExit("index.html 结构和预期不一致，没有改动")
    if ORIGINAL_SPLASH not in text and 'id="grok-boot"' not in text:
        raise SystemExit("启动遮罩的结构和 Cursor 3.32.10 不一致，没有改动")
    text = text.replace("<title>Cursor</title>\n", "<title>Cursor</title>\n" + LINK, 1)
    text = text.replace(ORIGINAL_SPLASH, SPLASH, 1)
    text = text.replace("</body>", SCRIPT + "  </body>", 1)
    index.write_text(text, encoding="utf-8")


def copy_film(target: Path) -> None:
    film = HERE.parent / "assets" / "boot.mp4"
    if film.is_file():
        shutil.copyfile(film, target / "boot.mp4")


def patch_workbench(app_dir: Path) -> Path:
    target = app_dir / "out" / "vs" / "code" / "electron-sandbox" / "workbench"
    html = target / "workbench.html"
    if not html.is_file():
        raise SystemExit(f"没找到 Agents Window 启动页：{html}")
    for name in ("grok-boot.js", "grok-boot.css"):
        shutil.copyfile(HERE / name, target / name)
    copy_film(target)
    text = html.read_text(encoding="utf-8")
    if MARKER not in text:
        css = '\t\t<link rel="stylesheet" href="../../../workbench/workbench.desktop.main.css">'
        script = '\t<script src="./workbench.js" type="module"></script>'
        if css not in text or script not in text:
            raise SystemExit("workbench.html 结构和 Cursor 3.32.10 不一致，没有改动")
        text = text.replace(
            css,
            css + f'\n\t\t<link rel="stylesheet" href="./grok-boot.css"> <!-- {MARKER} -->',
            1,
        )
        text = text.replace(
            script,
            f'\t<script src="./grok-boot.js"></script> <!-- {MARKER} -->\n' + script,
            1,
        )
        html.write_text(text, encoding="utf-8")
    return target


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("用法：apply.py <Cursor 的 resources/app 目录>")
    app_dir = Path(sys.argv[1]).resolve()
    workbench = patch_workbench(app_dir)
    print(f"已覆盖 {workbench}")
    try:
        target = renderer_dir(app_dir)
    except SystemExit as error:
        print(error)
        return
    for name in ("grok-boot.js", "grok-boot.css"):
        shutil.copyfile(HERE / name, target / name)
    copy_film(target)
    patch_html(target / "index.html")
    print(f"已覆盖 {target}")


if __name__ == "__main__":
    main()
