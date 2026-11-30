# Grok · Cursor Agent 开机动画

全屏开机序列。现在没有视频也能完整走完：标记、名字、接通、就绪。视频到了之后不用改动画代码。

## 接入视频

当前开场成片是 `assets/boot.mp4`。换片时覆盖这个文件即可。

把成片放到下面任一路径：

- `assets/boot.mp4`
- `assets/boot.webm`

刷新后再播，序列会在名字之后自动播放这段影像。若文件不在这两个路径，或片本身已经包含开场、不需要前面的标记，只改 `boot/config.js` 里的 `video` 和 `intro`。

点击画面或按 Esc 会跳过，直接进入就绪。系统打开「减少动态效果」时，序列会收成短淡入。

本地预览：

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

浏览器打开 `http://127.0.0.1:8000`。

阶段时长、进度和影像选择在 `boot/engine.js`，与页面无关，可用 `node --test boot/engine.test.js` 检查。

## 覆盖 Cursor Agents Window

Cursor 3.32 的 Agents Window 启动时会自己铺一层全窗遮罩。`cursor-overlay/apply.py` 把开机动画接到这层遮罩上，播完再揭开窗口。

```bash
python3 cursor-overlay/apply.py "/应用所在目录/resources/app"
```

Linux 解压后的目录是 `usr/share/cursor/resources/app`。macOS 一般是 `Cursor.app/Contents/Resources/app`。升级 Cursor 后要再跑一次。改过启动文件后，Cursor 会提示安装可能已损坏，这是校验发现文件被改过。
