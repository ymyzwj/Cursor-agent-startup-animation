/** 各阶段默认时长（毫秒）。减少动态效果时一律收束到 reduced。 */
export const TIMING = {
  void: 360,
  mark: 1100,
  name: 820,
  signal: 1680,
  ready: 680,
  leave: 560,
  reduced: 180,
};

/**
 * @param {{ reducedMotion?: "auto" | "always" | "never" }} config
 * @param {boolean} mediaMatches 系统是否要求减少动态效果
 */
export function prefersReduced(config, mediaMatches) {
  if (config.reducedMotion === "always") return true;
  if (config.reducedMotion === "never") return false;
  return Boolean(mediaMatches);
}

/**
 * 决定这次开机用哪条影像。显式 video.src 优先于探测结果。
 * @param {object} config
 * @param {{ src: string, ok: boolean }[] | null | undefined} probes
 */
export function resolveVideoSource(config, probes) {
  const maxMs = positiveMs(config.maxVideoMs, 20000);
  if (config.video?.src) {
    return {
      src: config.video.src,
      poster: config.video.poster ?? null,
      chapters: normalizeChapters(config.video.chapters),
      maxMs: positiveMs(config.video.maxMs, maxMs),
    };
  }
  const hit = (probes ?? []).find((item) => item && item.ok && item.src);
  if (!hit) return null;
  return {
    src: hit.src,
    poster: null,
    chapters: [],
    maxMs,
  };
}

/**
 * 排出本次要走的阶段。没有影像时用 signal 顶上，开机不会空等。
 * @returns {{ id: string, ms: number | null, cap?: number }[]}
 */
export function buildPlan({ intro = true, video = null, reducedMotion = false, maxVideoMs = 20000 }) {
  const t = (ms) => (reducedMotion ? Math.min(ms, TIMING.reduced) : ms);
  const plan = [{ id: "void", ms: t(TIMING.void) }];
  if (intro || !video) {
    plan.push({ id: "mark", ms: t(TIMING.mark) });
    plan.push({ id: "name", ms: t(TIMING.name) });
  }
  if (video) {
    plan.push({ id: "video", ms: null, cap: positiveMs(video.maxMs ?? maxVideoMs, 20000) });
  } else {
    plan.push({ id: "signal", ms: t(TIMING.signal) });
  }
  plan.push({ id: "ready", ms: t(TIMING.ready) });
  return plan;
}

/** 按时间取当前章节。chapters 需已按 at 升序。 */
export function chapterAt(chapters, timeSec) {
  if (!Array.isArray(chapters) || chapters.length === 0) return null;
  const time = Number(timeSec);
  if (!Number.isFinite(time)) return chapters[0];
  let current = chapters[0];
  for (const chapter of chapters) {
    if (chapter.at <= time) current = chapter;
    else break;
  }
  return current;
}

/**
 * 进度条比例，0 到 1。影像阶段用实际播放进度，其余阶段用阶段内比例。
 * 影像时长未知时按其上限估计权重，避免进度条在片头就走完。
 */
export function trackProgress(plan, phaseId, phaseRatio, videoRatio) {
  if (!Array.isArray(plan) || plan.length === 0) return 0;
  const weights = plan.map((phase) => (phase.id === "video" ? positiveMs(phase.cap, 4000) : phase.ms ?? 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return 0;
  let covered = 0;
  for (let index = 0; index < plan.length; index += 1) {
    const weight = weights[index];
    if (plan[index].id !== phaseId) {
      covered += weight;
      continue;
    }
    const ratio = plan[index].id === "video" && videoRatio != null ? videoRatio : phaseRatio;
    return clamp01((covered + weight * clamp01(ratio)) / total);
  }
  return 1;
}

/** 信号阶段里当前应显示的那一行。 */
export function signalLabel(labels, ratio) {
  if (!Array.isArray(labels) || labels.length === 0) return "";
  const index = Math.min(labels.length - 1, Math.floor(clamp01(ratio) * labels.length));
  return labels[index];
}

function normalizeChapters(chapters) {
  if (!Array.isArray(chapters)) return [];
  return chapters
    .filter((chapter) => chapter && typeof chapter.label === "string" && Number.isFinite(chapter.at))
    .map((chapter) => ({ at: chapter.at, label: chapter.label }))
    .sort((a, b) => a.at - b.at);
}

function positiveMs(value, fallback) {
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return number;
  return fallback;
}

function clamp01(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  if (number < 0) return 0;
  if (number > 1) return 1;
  return number;
}
