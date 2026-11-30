import {
  TIMING,
  buildPlan,
  chapterAt,
  prefersReduced,
  resolveVideoSource,
  signalLabel,
  trackProgress,
} from "./engine.js";

/**
 * 把开机动画挂到一个空容器上。
 *
 * const boot = createBootAnimation({
 *   root,
 *   config,
 *   onReveal() {},
 * });
 * boot.on("complete", () => {});
 * boot.start();
 *
 * 事件：phase（进入某阶段）、reveal（开始淡出、下层页面可露出）、
 * complete（淡出结束）、media-error（影像不可用，已改走信号阶段）。
 */
export function createBootAnimation({ root, config, probe = probeSource, now = () => performance.now() }) {
  if (!root) throw new Error("开机动画需要一个容器");

  const listeners = new Map();
  let generation = 0;
  let abort = null;
  let phase = "idle";
  let reduced = false;
  let frame = 0;
  let currentVideo = null;

  root.classList.add("boot");
  root.setAttribute("role", "status");
  root.setAttribute("aria-live", "polite");
  root.innerHTML = markup(config);
  const labelEl = root.querySelector("[data-boot-label]");
  const gestureEl = root.querySelector("[data-boot-gesture]");
  const frameEl = root.querySelector("[data-boot-frame]");
  const videoEl = root.querySelector("[data-boot-video]");
  const trackEl = root.querySelector("[data-boot-track]");

  gestureEl.textContent = config.labels?.gesture ?? "点击以继续";
  root.addEventListener("click", onRootClick);
  window.addEventListener("keydown", onKeydown);

  function on(event, fn) {
    const set = listeners.get(event) ?? new Set();
    set.add(fn);
    listeners.set(event, set);
    return () => set.delete(fn);
  }

  function emit(event, detail) {
    for (const fn of listeners.get(event) ?? []) fn(detail);
  }

  function setPhase(next) {
    phase = next;
    root.dataset.phase = next;
    root.dataset.boot = next;
  }

  function setTrack(ratio) {
    const value = Math.max(0, Math.min(1, ratio || 0));
    trackEl.style.setProperty("--p", String(value));
  }

  function setLabel(text) {
    labelEl.textContent = text ?? "";
  }

  function resetVisual() {
    cancelAnimationFrame(frame);
    root.hidden = false;
    root.removeAttribute("aria-hidden");
    root.setAttribute("aria-busy", "true");
    root.classList.remove("boot--drawn", "boot--named", "boot--video", "boot--film", "boot--leaving", "boot--reduced");
    videoEl.muted = config.sound !== true;
    frameEl.hidden = true;
    gestureEl.hidden = true;
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.load();
    setTrack(0);
    setLabel("");
    setPhase("idle");
  }

  async function start() {
    const gen = ++generation;
    abort?.abort();
    abort = new AbortController();
    const signal = abort.signal;
    resetVisual();

    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    reduced = prefersReduced(config, media?.matches);
    if (reduced) root.classList.add("boot--reduced");

    const probes = config.video?.src ? [] : await probeAll(config.candidates, probe, signal);
    if (stale(gen)) return;
    let video = resolveVideoSource(config, probes);
    currentVideo = video;
    let plan = buildPlan({
      intro: config.intro !== false,
      video,
      reducedMotion: reduced,
      maxVideoMs: config.maxVideoMs,
    });

    for (let index = 0; index < plan.length; index += 1) {
      if (stale(gen)) return;
      const step = plan[index];
      setPhase(step.id);
      applyClasses(step.id);
      emit("phase", { id: step.id });

      if (step.id === "video") {
        const outcome = await runVideo(video, step, signal, gen, plan);
        if (stale(gen)) return;
        if (outcome === "skip") break;
        if (outcome === "error") {
          emit("media-error", { src: video?.src ?? null });
          video = null;
          currentVideo = null;
          frameEl.hidden = true;
          root.classList.remove("boot--video", "boot--film");
          const replacement = buildPlan({ intro: false, video: null, reducedMotion: reduced }).filter((item) => item.id === "signal");
          plan = plan.slice(0, index).concat(replacement, plan.slice(index + 1));
          index -= 1;
        }
        continue;
      }

      const outcome = await runTimed(step, plan, signal, gen);
      if (stale(gen)) return;
      if (outcome === "skip") break;
    }

    if (stale(gen)) return;
    await leave(gen);
    if (stale(gen)) return;
    emit("complete", { video: Boolean(video) });
  }

  function skip() {
    if (phase === "idle" || phase === "done") return;
    abort?.abort();
  }

  function destroy() {
    generation += 1;
    abort?.abort();
    cancelAnimationFrame(frame);
    root.removeEventListener("click", onRootClick);
    window.removeEventListener("keydown", onKeydown);
  }

  function onRootClick(event) {
    if (event.target.closest("[data-boot-gesture]")) return;
    skip();
  }

  function onKeydown(event) {
    if (event.key !== "Escape" && event.key !== "Enter") return;
    if (root.hidden) return;
    if (event.key === "Enter" && !gestureEl.hidden) {
      gestureEl.click();
      return;
    }
    skip();
  }

  function applyClasses(id) {
    if (id === "mark" || id === "name" || id === "signal" || id === "video" || id === "ready") {
      root.classList.add("boot--drawn");
    }
    if (id === "name" || id === "signal" || id === "video" || id === "ready") {
      root.classList.add("boot--named");
    }
    if (id === "video") {
      frameEl.hidden = false;
      root.classList.add("boot--video");
      if (config.intro === false) root.classList.add("boot--film");
    }
  }

  function runTimed(step, plan, signal, gen) {
    const duration = step.ms ?? 0;
    const started = now();
    return new Promise((resolve) => {
      const finish = (reason) => {
        signal.removeEventListener("abort", onAbort);
        cancelAnimationFrame(frame);
        resolve(reason);
      };
      const onAbort = () => finish("skip");
      signal.addEventListener("abort", onAbort);
      const tick = (time) => {
        if (stale(gen)) return finish("skip");
        const ratio = duration <= 0 ? 1 : Math.min(1, (time - started) / duration);
        setTrack(trackProgress(plan, step.id, ratio, null));
        setLabel(textFor(step.id, ratio, null));
        if (ratio >= 1) return finish("done");
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
  }

  function runVideo(source, step, signal, gen, plan) {
    return new Promise((resolve) => {
      let settled = false;
      let capTimer = 0;
      const finish = (reason) => {
        if (settled) return;
        settled = true;
        clearTimeout(capTimer);
        cancelAnimationFrame(frame);
        signal.removeEventListener("abort", onAbort);
        videoEl.removeEventListener("ended", onEnded);
        videoEl.removeEventListener("error", onError);
        videoEl.pause();
        gestureEl.hidden = true;
        resolve(reason);
      };
      const onAbort = () => finish("skip");
      const onEnded = () => finish("done");
      const onError = () => finish("error");
      signal.addEventListener("abort", onAbort);

      prepareVideo(videoEl, source, signal)
        .then(() => {
          if (settled || stale(gen)) return finish("skip");
          videoEl.addEventListener("ended", onEnded);
          videoEl.addEventListener("error", onError);
          let awaitingGesture = false;
          const startCap = () => {
            clearTimeout(capTimer);
            capTimer = window.setTimeout(() => finish("done"), step.cap);
          };
          const tick = () => {
            if (settled) return;
            const duration = videoEl.duration;
            const ratio = Number.isFinite(duration) && duration > 0 ? videoEl.currentTime / duration : 0;
            setTrack(trackProgress(plan, "video", ratio, ratio));
            if (!awaitingGesture) setLabel(textFor("video", ratio, videoEl.currentTime));
            frame = requestAnimationFrame(tick);
          };
          frame = requestAnimationFrame(tick);
          const played = videoEl.play();
          if (played?.then) {
            played
              .then(() => {
                if (!settled) startCap();
              })
              .catch(() => {
                if (settled) return;
                awaitingGesture = true;
                waitForGesture(signal).then((action) => {
                  awaitingGesture = false;
                  if (action !== "play" || settled) return;
                  videoEl
                    .play()
                    .then(() => {
                      gestureEl.hidden = true;
                      if (!settled) startCap();
                    })
                    .catch(() => finish("error"));
                });
              });
          } else {
            startCap();
          }
        })
        .catch((error) => {
          if (error?.name === "AbortError" || signal.aborted) return finish("skip");
          finish("error");
        });
    });
  }

  function waitForGesture(signal) {
    gestureEl.hidden = false;
    setLabel(config.labels?.gesture ?? "点击以继续");
    gestureEl.focus();
    return new Promise((resolve) => {
      const play = () => done("play");
      const aborting = () => done("skip");
      const done = (action) => {
        gestureEl.removeEventListener("click", play);
        signal.removeEventListener("abort", aborting);
        resolve(action);
      };
      gestureEl.addEventListener("click", play);
      signal.addEventListener("abort", aborting);
    });
  }

  function textFor(id, ratio, timeSec) {
    const labels = config.labels ?? {};
    if (id === "signal") return signalLabel(labels.signal, ratio);
    if (id === "video") {
      const chapter = chapterAt(currentVideo?.chapters, timeSec);
      return chapter?.label || labels.video || "影像";
    }
    return labels[id] ?? "";
  }

  function leave(gen) {
    setPhase("ready");
    setLabel(config.labels?.ready ?? "就绪");
    setTrack(1);
    root.classList.add("boot--drawn", "boot--named", "boot--leaving");
    root.setAttribute("aria-busy", "false");
    emit("reveal", { video: Boolean(currentVideo) });
    return wait(reduced ? TIMING.reduced : TIMING.leave).then(() => {
      if (stale(gen)) return;
      root.hidden = true;
      root.setAttribute("aria-hidden", "true");
      setPhase("done");
    });
  }

  function stale(gen) {
    return gen !== generation;
  }

  return {
    start,
    skip,
    destroy,
    on,
    get phase() {
      return phase;
    },
  };
}

function markup(config) {
  const title = escapeText(config.title ?? "Grok");
  const role = escapeText(config.role ?? "Cursor Agent");
  return `
    <div class="boot__stack">
      <svg class="boot__mark" viewBox="0 0 48 48" aria-hidden="true">
        <circle class="boot__ring" cx="24" cy="24" r="16" pathLength="100"></circle>
        <circle class="boot__core" cx="24" cy="24" r="2.2"></circle>
      </svg>
      <h1 class="boot__title">${title}</h1>
      <p class="boot__role">${role}</p>
      <div class="boot__track" aria-hidden="true"><span data-boot-track></span></div>
      <p class="boot__label" data-boot-label></p>
      <button type="button" class="boot__gesture" data-boot-gesture hidden></button>
      <div class="boot__frame" data-boot-frame hidden>
        <video data-boot-video playsinline preload="auto"></video>
      </div>
    </div>
  `;
}

function prepareVideo(video, source, signal) {
  if (!source?.src) return Promise.reject(new Error("missing-video"));
  video.poster = source.poster ?? "";
  video.src = source.src;
  video.load();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => fail(new Error("timeout")), 8000);
    const ok = () => done(resolve);
    const bad = () => fail(new Error("decode"));
    const aborted = () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      fail(error);
    };
    function done(settle) {
      window.clearTimeout(timer);
      video.removeEventListener("loadeddata", ok);
      video.removeEventListener("error", bad);
      signal.removeEventListener("abort", aborted);
      settle();
    }
    function fail(error) {
      window.clearTimeout(timer);
      video.removeEventListener("loadeddata", ok);
      video.removeEventListener("error", bad);
      signal.removeEventListener("abort", aborted);
      reject(error);
    }
    if (video.readyState >= 2) {
      done(resolve);
      return;
    }
    video.addEventListener("loadeddata", ok);
    video.addEventListener("error", bad);
    signal.addEventListener("abort", aborted);
  });
}

async function probeAll(candidates, probe, signal) {
  const list = Array.isArray(candidates) ? candidates : [];
  const results = await Promise.all(
    list.map(async (src) => {
      try {
        return { src, ok: await probe(src, signal) };
      } catch {
        return { src, ok: false };
      }
    }),
  );
  return results;
}

async function probeSource(src, signal) {
  const response = await fetch(src, { method: "HEAD", signal });
  return response.ok;
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function escapeText(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
