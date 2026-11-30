#!/usr/bin/env python3
"""把开机动画接到 Cursor Agents Window 与主窗口的启动遮罩上。

目标是 Cursor 3.32+ 的 molten 渲染页与 workbench 启动页。升级 Cursor 后需要再跑一次。
支持 --restore 还原原始启动文件，支持 --agents-only 仅覆盖 Agents Window（避免触发完整性校验提示）。
"""

from __future__ import annotations

import argparse
import os
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MARKER = "grok-boot-overlay"
BACKUP_SUFFIX = ".grok-boot.bak"
OVERLAY_FILES = ("grok-boot.js", "grok-boot.css")
FILM_FILES = ("boot.webm", "boot.mp4")

LINK = f'    <link rel="stylesheet" href="./grok-boot.css" /> <!-- {MARKER} -->\n'
SCRIPT = f'    <script src="./grok-boot.js"></script> <!-- {MARKER} -->\n'
SPLASH = f"""    <div id="boot-splash"> <!-- {MARKER} -->
      <span class="boot__decoy" aria-hidden="true"></span>
      <div id="grok-boot"></div>
    </div>"""
SPLASH_RE = re.compile(
    r'[ \t]*<div id="boot-splash">(?:[\s\S]*?<div id="grok-boot"></div>\s*|[\s\S]*?)</div>'
)


def detect_app_dir() -> Path | None:
    candidates: list[Path] = []
    if sys.platform == "win32":
        local_app = os.environ.get("LOCALAPPDATA")
        program_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        if local_app:
            candidates.append(Path(local_app) / "Programs" / "cursor" / "resources" / "app")
        candidates.append(Path(program_files) / "Cursor" / "resources" / "app")
    elif sys.platform == "darwin":
        candidates.append(Path("/Applications/Cursor.app/Contents/Resources/app"))
    else:
        candidates.extend(
            [
                Path("/usr/share/cursor/resources/app"),
                Path("/opt/Cursor/resources/app"),
            ]
        )

    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return None


def backup_file(path: Path) -> Path:
    backup = path.with_name(path.name + BACKUP_SUFFIX)
    if not backup.exists():
        shutil.copyfile(path, backup)
    return backup


def restore_dir(target: Path, html_name: str) -> bool:
    html = target / html_name
    backup = html.with_name(html.name + BACKUP_SUFFIX)
    restored = False
    if backup.is_file():
        shutil.copyfile(backup, html)
        backup.unlink()
        restored = True
    for name in (*OVERLAY_FILES, *FILM_FILES):
        injected = target / name
        if injected.is_file():
            injected.unlink()
            restored = True
    return restored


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
    backup_file(index)
    text = index.read_text(encoding="utf-8")
    if "<title>Cursor</title>" not in text or "</body>" not in text:
        raise SystemExit("index.html 结构和预期不一致，没有改动")
    if not SPLASH_RE.search(text):
        raise SystemExit("启动遮罩的结构和预期不一致，没有改动")

    if f"<!-- {MARKER} -->" not in text or 'href="./grok-boot.css"' not in text:
        text = text.replace("<title>Cursor</title>\n", "<title>Cursor</title>\n" + LINK, 1)
    text = SPLASH_RE.sub(SPLASH, text, count=1)
    if 'src="./grok-boot.js"' not in text:
        text = text.replace("</body>", SCRIPT + "  </body>", 1)
    index.write_text(text, encoding="utf-8")


def copy_films(target: Path) -> list[str]:
    copied: list[str] = []
    for name in FILM_FILES:
        film = HERE.parent / "assets" / name
        if film.is_file():
            shutil.copyfile(film, target / name)
            copied.append(name)
    if "boot.mp4" in copied and "boot.webm" not in copied:
        print(
            "提示：只找到了 assets/boot.mp4。Cursor 内置 Electron 通常不支持 H.264/AAC，"
            "建议同时提供 VP9/Opus 编码的 assets/boot.webm。",
            file=sys.stderr,
        )
    return copied


def patch_workbench(app_dir: Path) -> Path:
    target = app_dir / "out" / "vs" / "code" / "electron-sandbox" / "workbench"
    html = target / "workbench.html"
    if not html.is_file():
        raise SystemExit(f"没找到主窗口启动页：{html}")
    for name in OVERLAY_FILES:
        shutil.copyfile(HERE / name, target / name)
    copy_films(target)
    backup_file(html)
    text = html.read_text(encoding="utf-8")
    if MARKER not in text:
        css = '\t\t<link rel="stylesheet" href="../../../workbench/workbench.desktop.main.css">'
        script = '\t<script src="./workbench.js" type="module"></script>'
        if css not in text or script not in text:
            raise SystemExit("workbench.html 结构和 Cursor 3.32+ 不一致，没有改动")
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


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="将 Grok 开机动画安装或还原到 Cursor")
    parser.add_argument(
        "app_dir",
        nargs="?",
        help="Cursor 的 resources/app 目录（留空时自动探测常见安装路径）",
    )
    parser.add_argument(
        "--agents-only",
        action="store_true",
        help="仅覆盖 Agents Window (molten)，不修改 workbench.html（可避免损坏提示）",
    )
    parser.add_argument(
        "--restore",
        action="store_true",
        help="从备份还原 Cursor 原始启动文件并移除注入文件",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    app_dir = Path(args.app_dir).resolve() if args.app_dir else detect_app_dir()
    if app_dir is None or not app_dir.is_dir():
        raise SystemExit(
            "未自动找到 Cursor 的 resources/app 目录。\n"
            "请手动传入路径，例如：\n"
            '  Windows: python cursor-overlay/apply.py "C:\\Program Files\\Cursor\\resources\\app"\n'
            '  macOS:   python3 cursor-overlay/apply.py "/Applications/Cursor.app/Contents/Resources/app"\n'
            '  Linux:   python3 cursor-overlay/apply.py "/usr/share/cursor/resources/app"'
        )

    try:
        if args.restore:
            wb = app_dir / "out" / "vs" / "code" / "electron-sandbox" / "workbench"
            molten = app_dir / "molten" / "dist" / "renderer"
            done_any = False
            if restore_dir(wb, "workbench.html"):
                print(f"已还原 {wb}")
                done_any = True
            if restore_dir(molten, "index.html"):
                print(f"已还原 {molten}")
                done_any = True
            if not done_any:
                print("没有找到需要还原的备份或注入文件。")
            return

        if not args.agents_only:
            workbench = patch_workbench(app_dir)
            print(f"已覆盖 {workbench}")

        try:
            target = renderer_dir(app_dir)
        except SystemExit as error:
            print(error)
            return

        for name in OVERLAY_FILES:
            shutil.copyfile(HERE / name, target / name)
        copied = copy_films(target)
        patch_html(target / "index.html")
        print(f"已覆盖 {target}（视频资源：{', '.join(copied) if copied else '无，将使用内置动画'}）")
    except PermissionError as err:
        hint = "请以管理员身份运行终端后再执行。" if sys.platform == "win32" else "请使用 sudo 或检查目录权限后再执行。"
        raise SystemExit(f"写入失败（权限不足）：{err}\n{hint}") from err


if __name__ == "__main__":
    main()
