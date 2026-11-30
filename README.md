# Grok · Cursor Agent 开机动画

全屏开机序列。没有视频时会走完标记、名字、接通、就绪。现在仓库里已经放了成片，浏览器预览和 Cursor 窗口遮罩都会播它，但两边不读同一份配置。

## 现在的文件

- `index.html`：浏览器预览
- `boot/config.js`：只给浏览器预览用
- `boot/animation.js`、`boot/boot.css`、`boot/main.js`：预览页面的播放和样式
- `boot/engine.js`、`boot/engine.test.js`：阶段、进度和选片，与页面分开
- `assets/boot.mp4`：当前成片，H.264，约 10 秒
- `assets/boot.webm`：同一段成片的 VP9 + Opus。Cursor 自带的 Electron 没有 H.264/AAC 解码器，窗口里优先播这个
- `cursor-overlay/apply.py`：把遮罩脚本和成片写进 Cursor
- `cursor-overlay/grok-boot.js`、`cursor-overlay/grok-boot.css`：Cursor 窗口里实际播放的那一层

`boot/config.js` 里现在是 `intro: false`，并且 `video.src` 写成了 `assets/boot.mp4`。浏览器预览因此直接播这段成片，前面不再出现标记和名字。片内字幕按配置里的章节走：欢迎来到我的世界、我是 Grok、新纪元、开始。

`candidates` 只有在去掉 `video.src` 之后才会生效，顺序是先 `assets/boot.mp4`，再 `assets/boot.webm`。换一条片时，两个文件一起换；若新片还要前面的标记，把 `intro` 改回 `true`。

点击画面或按 Esc 会跳过。成片有对白，自动播放被拦住时点一下再出声。系统打开「减少动态效果」时，标记、名字、接通、就绪这些计时阶段会缩短。当前配置仍会播放成片，成片本身不会被收成短淡入。

本地预览：

```bash
python -m http.server 8000 --bind 127.0.0.1
```

浏览器打开 `http://127.0.0.1:8000`。

阶段时长、进度和影像选择在 `boot/engine.js`，可用 `node --test boot/engine.test.js` 检查。

## 覆盖 Cursor Agents Window

Cursor 3.32 这一代的 Agents Window 启动时会自己铺一层全窗遮罩。`cursor-overlay/apply.py` 把开机动画接到这层遮罩上，播完再揭开窗口。

窗口里的 `grok-boot.js` 不读 `boot/config.js`。它先播拷进去的 `boot.webm`，失败再播 `boot.mp4`，两个都播不了就改走内置的标记动画。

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

默认会改两处启动页：`out/vs/code/electron-sandbox/workbench/workbench.html`，以及 `molten/dist/renderer/index.html`。升级 Cursor 后要再跑一次。改过 `workbench.html` 后，Cursor 会提示安装可能已损坏，这是校验发现文件被改过。可以点右上角齿轮忽略，或加 `--agents-only`，那样只改 molten 里的 Agents Window。
