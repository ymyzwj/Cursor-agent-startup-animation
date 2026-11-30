# Grok · Cursor Agent 开机动画

全屏开机序列。现在没有视频也能完整走完：标记、名字、接通、就绪。视频到了之后不用改动画代码。

## 接入视频

当前开场成片是 `assets/boot.mp4`，并附带 Electron 原生兼容的 `assets/boot.webm`（VP9 + Opus）。换片时覆盖这两个文件即可（Cursor 内置的开源 Electron 不含 H.264/AAC 解码器，请优先提供 `.webm`）。

把成片放到下面任一路径：

- `assets/boot.webm`（Cursor / Electron 推荐）
- `assets/boot.mp4`

刷新后再播，序列会在名字之后自动播放这段影像。若文件不在这两个路径，或片本身已经包含开场、不需要前面的标记，只改 `boot/config.js` 里的 `video` 和 `intro`。

点击画面或按 Esc 会跳过，直接进入就绪。系统打开「减少动态效果」时，序列会收成短淡入。

本地预览：

```bash
python -m http.server 8000 --bind 127.0.0.1
```

浏览器打开 `http://127.0.0.1:8000`。

阶段时长、进度和影像选择在 `boot/engine.js`，与页面无关，可用 `node --test boot/engine.test.js` 检查。

## 覆盖 Cursor Agents Window

Cursor 3.32+ 的 Agents Window 启动时会自己铺一层全窗遮罩。`cursor-overlay/apply.py` 把开机动画接到这层遮罩上，播完再揭开窗口。

```bash
# 自动探测 Cursor 安装路径（Windows 若装在 Program Files 需以管理员身份运行）
python cursor-overlay/apply.py

# 或手动指定路径
python cursor-overlay/apply.py "C:\Program Files\Cursor\resources\app"

# 仅覆盖 Agents Window（不修改 workbench.html，不会触发“安装可能已损坏”提示）
python cursor-overlay/apply.py --agents-only

# 一键还原备份并移除注入
python cursor-overlay/apply.py --restore
```

常见路径：
- Windows：`C:\Program Files\Cursor\resources\app` 或 `%LOCALAPPDATA%\Programs\cursor\resources\app`
- macOS：`/Applications/Cursor.app/Contents/Resources/app`
- Linux：`/usr/share/cursor/resources/app`

升级 Cursor 后要再跑一次。改过 `workbench.html` 后，Cursor 会提示安装可能已损坏，这是校验发现文件被改过（可点右上角齿轮忽略，或加 `--agents-only` 仅覆盖 Agents Window）。
