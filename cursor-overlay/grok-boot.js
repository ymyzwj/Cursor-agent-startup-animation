(() => {
  if (window.__grokBootInstalled) return;
  window.__grokBootInstalled = true;
  window.__grokBootDone = false;

  const originalRemove = Element.prototype.remove;
  Element.prototype.remove = function remove() {
    if (!window.__grokBootDone && isSplash(this)) {
      window.__grokPendingSplash = this;
      return;
    }
    return originalRemove.call(this);
  };

  const stageReady = document.getElementById("grok-boot");
  if (stageReady) start(stageReady, document.getElementById("boot-splash"));

  const observer = new MutationObserver(() => {
    const host = document.querySelector('[data-component="welcome-splash"]');
    if (!host || host.querySelector("#grok-boot")) return;
    const stage = document.createElement("div");
    stage.id = "grok-boot";
    host.appendChild(stage);
    start(stage, host);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  function start(stage, host) {
    if (stage.dataset.ready === "1") return;
    stage.dataset.ready = "1";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) stage.classList.add("boot--reduced");
    build(stage);
    if (host) cover(host);
    const steps = reduced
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
    run(stage, host, steps, reduced);
  }

  function cover(host) {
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
      host.style.display = "grid";
      requestAnimationFrame(hold);
    };
    requestAnimationFrame(hold);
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
    let started = performance.now();
    stage.addEventListener("click", () => {
      stopped = true;
    });
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape") stopped = true;
    });

    const frame = (now) => {
      if (stopped || index >= steps.length) {
        reveal(host, reduced);
        return;
      }
      const [id, duration, caption] = steps[index];
      const ratio = duration <= 0 ? 1 : Math.min(1, (now - started) / duration);
      if (id !== "void") stage.classList.add("boot--drawn");
      if (id === "name" || id === "signal" || id === "ready") stage.classList.add("boot--named");
      label.textContent = id === "signal" ? signal[Math.min(signal.length - 1, Math.floor(ratio * signal.length))] : caption;
      fill.style.setProperty("--p", String((covered + duration * ratio) / known));
      if (ratio < 1) {
        requestAnimationFrame(frame);
        return;
      }
      covered += duration;
      index += 1;
      started = performance.now();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function reveal(host, reduced) {
    if (window.__grokBootDone) return;
    window.__grokBootDone = true;
    const splash = host && host.isConnected ? host : window.__grokPendingSplash;
    if (!splash) return;
    splash.style.transition = `opacity ${reduced ? 160 : 560}ms ease`;
    splash.style.opacity = "0";
    window.setTimeout(() => {
      originalRemove.call(splash);
      window.__grokPendingSplash = null;
    }, reduced ? 160 : 560);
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
