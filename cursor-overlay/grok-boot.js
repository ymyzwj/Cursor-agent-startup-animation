(() => {
  if (window.__grokBootInstalled) return;
  window.__grokBootInstalled = true;
  window.__grokBootDone = false;

  const originalRemove = Element.prototype.remove;
  const pendingSplashes = new Set();
  const cleanups = [];
  let started = false;
  let activeFilm = null;
  let activeBlobUrl = null;

  Element.prototype.remove = function remove() {
    if (!window.__grokBootDone && isSplash(this)) {
      pendingSplashes.add(this);
      return;
    }
    return originalRemove.call(this);
  };

  const observer = new MutationObserver(() => {
    if (window.__grokBootDone || started) {
      observer.disconnect();
      return;
    }
    const host = document.querySelector('[data-component="welcome-splash"]');
    if (!host || host.querySelector("#grok-boot")) return;
    const stage = document.createElement("div");
    stage.id = "grok-boot";
    host.appendChild(stage);
    start(stage, host);
  });

  const stageReady = document.getElementById("grok-boot");
  if (stageReady) {
    start(stageReady, document.getElementById("boot-splash"));
  } else {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  function start(stage, host) {
    if (started || window.__grokBootDone || stage.dataset.ready === "1") return;
    started = true;
    stage.dataset.ready = "1";
    observer.disconnect();

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) stage.classList.add("boot--reduced");
    if (host) cover(host, stage);
    playOpeningFilm(stage, host, reduced);
  }

  function cover(host, stage) {
    // Cursor molten 的退出逻辑会对 #boot-splash.firstElementChild 执行 Web Animation 淡出。
    // 放一个隐藏哑节点在第一位，避免 #grok-boot 被 Cursor 提前淡出成透明黑屏。
    if (host.id === "boot-splash" && host.firstElementChild === stage) {
      const decoy = document.createElement("span");
      decoy.className = "boot__decoy";
      decoy.setAttribute("aria-hidden", "true");
      host.insertBefore(decoy, stage);
    }

    host.style.background = "#090909";
    host.style.pointerEvents = "auto";
    host.style.opacity = "1";
    const logos = host.querySelector(".welcome-splash-early-logo-container");
    if (logos) logos.style.display = "none";
    const backdrop = host.querySelector(".welcome-splash-early-background");
    if (backdrop) backdrop.style.background = "#090909";

    const hold = () => {
      if (window.__grokBootDone) return;
      host.style.opacity = "1";
      // 双重保险：取消任何试图把 #grok-boot 淡出的外部 Web Animation
      if (typeof stage.getAnimations === "function") {
        for (const anim of stage.getAnimations()) {
          anim.cancel();
        }
      }
      requestAnimationFrame(hold);
    };
    requestAnimationFrame(hold);
  }

  async function resolveMediaUrl(src) {
    // 通过 fetch 转成内存 Blob URL 播放，绕开 Electron 自定义协议（vscode-file://）
    // 对大于 1MB 视频流式 Range 请求导致的解码停在首帧问题。
    try {
      const response = await fetch(src);
      if (!response.ok) return null;
      const blob = await response.blob();
      if (!blob || blob.size === 0) return null;
      return { url: URL.createObjectURL(blob), isBlob: true };
    } catch {
      return { url: src, isBlob: false };
    }
  }

  function playOpeningFilm(stage, host, reduced) {
    // 优先使用 Electron 原生解码的 WebM (VP9/Opus)，再回退 MP4
    const candidates = ["./boot.webm", "./boot.mp4"];
    tryCandidate(0);

    async function tryCandidate(idx) {
      if (window.__grokBootDone) return;
      if (idx >= candidates.length) {
        build(stage);
        run(stage, host, proceduralSteps(reduced), reduced);
        return;
      }

      const resolved = await resolveMediaUrl(candidates[idx]);
      if (window.__grokBootDone) {
        if (resolved?.isBlob) URL.revokeObjectURL(resolved.url);
        return;
      }
      if (!resolved) {
        tryCandidate(idx + 1);
        return;
      }

      const film = document.createElement("video");
      film.className = "boot__film";
      film.playsInline = true;
      film.preload = "auto";
      activeFilm = film;
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
        activeBlobUrl = null;
      }
      if (resolved.isBlob) activeBlobUrl = resolved.url;

      let settled = false;
      let loadTimer = 0;

      const failCandidate = () => {
        if (settled || window.__grokBootDone) return;
        settled = true;
        window.clearTimeout(loadTimer);
        film.pause();
        film.removeAttribute("src");
        film.load();
        if (activeFilm === film) activeFilm = null;
        if (resolved.isBlob && activeBlobUrl === resolved.url) {
          URL.revokeObjectURL(activeBlobUrl);
          activeBlobUrl = null;
        }
        tryCandidate(idx + 1);
      };

      const onReady = () => {
        if (settled || window.__grokBootDone) return;
        settled = true;
        window.clearTimeout(loadTimer);
        startVideoPlayback(film, stage, host, reduced);
      };

      // 先挂监听器再设置 src；blob 模式下 canplay 与 loadeddata 几乎同时到达
      film.addEventListener("error", failCandidate, { once: true });
      film.addEventListener("canplay", onReady, { once: true });
      film.addEventListener("loadeddata", onReady, { once: true });
      loadTimer = window.setTimeout(failCandidate, 5000);

      stage.replaceChildren(film);
      film.src = resolved.url;
      film.load();
      if (film.readyState >= 2) {
        onReady();
      }
    }
  }

  function startVideoPlayback(film, stage, host, reduced) {
    let playing = false;
    let mutedFallback = false;
    let clickAttemptsWhileStopped = 0;
    let hintEl = null;

    const showHint = (message) => {
      if (!message) {
        if (hintEl) {
          originalRemove.call(hintEl);
          hintEl = null;
        }
        return;
      }
      if (!hintEl) {
        hintEl = text("p", "boot__hint", message);
        stage.appendChild(hintEl);
      } else {
        hintEl.textContent = message;
      }
    };

    const maxDurationMs =
      Number.isFinite(film.duration) && film.duration > 0
        ? Math.max(16000, Math.ceil(film.duration * 1000) + 2500)
        : 16000;

    const stop = () => reveal(host, reduced);
    const cap = window.setTimeout(stop, maxDurationMs);

    const tryMutedAutoplay = () => {
      if (window.__grokBootDone || playing) return;
      film.muted = true;
      film.defaultMuted = true;
      mutedFallback = true;
      const mutedPlay = film.play();
      if (mutedPlay && typeof mutedPlay.then === "function") {
        mutedPlay
          .then(() => {
            if (!window.__grokBootDone && mutedFallback) {
              showHint("已静音播放 · 点击开启声音 · Esc 跳过");
            }
          })
          .catch(() => {
            mutedFallback = false;
            if (!window.__grokBootDone && !playing) {
              showHint("点击播放 · Esc 跳过");
            }
          });
      }
    };

    const attemptAutoplay = () => {
      if (window.__grokBootDone || playing) return;
      const played = film.play();
      if (played && typeof played.catch === "function") {
        played.catch(() => {
          tryMutedAutoplay();
        });
      }
    };

    // 若 Electron 窗口在 show:false 隐藏态启动，等到窗口变为可见时再补一次起播
    const onVisibility = () => {
      if (document.visibilityState === "visible" && !playing && !window.__grokBootDone) {
        attemptAutoplay();
      }
    };

    // 看门狗：1.2 秒后若仍停在首帧未推进，强制尝试静音起播或展示交互提示
    const watchdog = window.setTimeout(() => {
      if (!window.__grokBootDone && !playing && film.currentTime < 0.05) {
        tryMutedAutoplay();
      }
    }, 1200);

    const onKeydown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        stop();
      }
    };

    const onClick = (event) => {
      event.stopPropagation();
      if (!playing) {
        clickAttemptsWhileStopped += 1;
        if (clickAttemptsWhileStopped >= 2) {
          stop();
          return;
        }
        film.muted = false;
        mutedFallback = false;
        showHint("");
        const p = film.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            // 若有声仍失败则静音再试一次，不行则直接退出不卡住用户
            film.muted = true;
            film.play().catch(stop);
          });
        }
        return;
      }
      if (mutedFallback) {
        film.muted = false;
        mutedFallback = false;
        showHint("");
        return;
      }
      stop();
    };

    const markPlaying = () => {
      if (!playing && film.currentTime >= 0) {
        playing = true;
        window.clearTimeout(watchdog);
      }
    };

    cleanups.push(() => {
      window.clearTimeout(cap);
      window.clearTimeout(watchdog);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeydown, true);
      stage.removeEventListener("click", onClick);
      showHint("");
    });

    film.addEventListener("playing", markPlaying);
    film.addEventListener("timeupdate", () => {
      if (film.currentTime > 0.05) markPlaying();
    });
    film.addEventListener("ended", stop, { once: true });
    document.addEventListener("visibilitychange", onVisibility);
    stage.addEventListener("click", onClick);
    window.addEventListener("keydown", onKeydown, true);

    attemptAutoplay();
  }

  function proceduralSteps(reduced) {
    return reduced
      ? [
          ["void", 120, ""],
          ["mark", 160, "标记"],
          ["name", 160, "识别"],
          ["signal", 180, "打开会话"],
          ["ready", 120, "就绪"],
        ]
      : [
          ["void", 360, ""],
          ["mark", 1100, "标记"],
          ["name", 820, "识别"],
          ["signal", 1680, null],
          ["ready", 680, "就绪"],
        ];
  }

  function build(stage) {
    stage.replaceChildren(stack());
  }

  function stack() {
    const root = el("div", "boot__stack");
    root.append(
      mark(),
      text("h1", "boot__title", "Grok"),
      text("p", "boot__role", "Cursor Agent"),
      track(),
      text("p", "boot__label", ""),
    );
    return root;
  }

  function mark() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "boot__mark");
    svg.setAttribute("viewBox", "0 0 48 48");
    svg.setAttribute("aria-hidden", "true");
    svg.append(circle("boot__ring", "16"), circle("boot__core", "2.2"));
    return svg;
  }

  function circle(className, radius) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    node.setAttribute("class", className);
    node.setAttribute("cx", "24");
    node.setAttribute("cy", "24");
    node.setAttribute("r", radius);
    node.setAttribute("pathLength", "100");
    return node;
  }

  function track() {
    const bar = el("div", "boot__track");
    const fill = el("span", "");
    fill.setAttribute("data-boot-track", "");
    bar.append(fill);
    return bar;
  }

  function run(stage, host, steps, reduced) {
    const label = stage.querySelector(".boot__label");
    const fill = stage.querySelector("[data-boot-track]");
    const signal = ["读取身份", "挂载工具", "打开会话"];
    const known = steps.reduce((sum, step) => sum + step[1], 0);
    let stopped = false;
    let covered = 0;
    let index = 0;
    let startedAt = performance.now();

    const onClick = (event) => {
      event.stopPropagation();
      stopped = true;
    };
    const onKeydown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        stopped = true;
      }
    };

    stage.addEventListener("click", onClick);
    window.addEventListener("keydown", onKeydown, true);
    cleanups.push(() => {
      stage.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKeydown, true);
    });

    const frame = (now) => {
      if (stopped || index >= steps.length) {
        reveal(host, reduced);
        return;
      }
      const [id, duration, caption] = steps[index];
      const ratio = duration <= 0 ? 1 : Math.min(1, (now - startedAt) / duration);
      if (id !== "void") stage.classList.add("boot--drawn");
      if (id === "name" || id === "signal" || id === "ready") stage.classList.add("boot--named");
      label.textContent =
        id === "signal"
          ? signal[Math.min(signal.length - 1, Math.floor(ratio * signal.length))]
          : caption;
      fill.style.setProperty("--p", String((covered + duration * ratio) / known));
      if (ratio < 1) {
        requestAnimationFrame(frame);
        return;
      }
      covered += duration;
      index += 1;
      startedAt = performance.now();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function reveal(host, reduced) {
    if (window.__grokBootDone) return;
    window.__grokBootDone = true;
    observer.disconnect();
    Element.prototype.remove = originalRemove;

    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch {
        // ignore cleanup errors
      }
    }

    if (activeFilm) {
      try {
        activeFilm.pause();
        activeFilm.muted = true;
      } catch {
        // ignore media pause errors
      }
    }

    const targets = new Set(pendingSplashes);
    if (host && host.isConnected) targets.add(host);
    pendingSplashes.clear();

    const fadeMs = reduced ? 160 : 560;
    for (const splash of targets) {
      splash.style.transition = `opacity ${fadeMs}ms ease`;
      splash.classList.add("grok-boot--leaving");
      splash.style.opacity = "0";
    }

    window.setTimeout(() => {
      if (activeFilm) {
        activeFilm.removeAttribute("src");
        activeFilm.load();
        activeFilm = null;
      }
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
        activeBlobUrl = null;
      }
      for (const splash of targets) {
        if (splash.isConnected) originalRemove.call(splash);
      }
      const bootStyle = document.getElementById("boot-splash-style");
      if (bootStyle) originalRemove.call(bootStyle);
    }, fadeMs);
  }

  function isSplash(node) {
    return node?.dataset?.component === "welcome-splash" || node?.id === "boot-splash";
  }

  function el(tag, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function text(tag, className, value) {
    const node = el(tag, className);
    node.textContent = value;
    return node;
  }
})();
