import test from "node:test";
import assert from "node:assert/strict";
import {
  TIMING,
  buildPlan,
  chapterAt,
  prefersReduced,
  resolveVideoSource,
  signalLabel,
  trackProgress,
} from "./engine.js";

test("没有影像时用信号阶段顶上，并保留开场", () => {
  const plan = buildPlan({ intro: true, video: null, reducedMotion: false });
  assert.deepEqual(
    plan.map((phase) => phase.id),
    ["void", "mark", "name", "signal", "ready"],
  );
  assert.equal(plan.find((phase) => phase.id === "signal").ms, TIMING.signal);
});

test("成片模式去掉标记和名字，只留空隙、影像和就绪", () => {
  const plan = buildPlan({
    intro: false,
    video: { maxMs: 8000 },
    reducedMotion: false,
  });
  assert.deepEqual(
    plan.map((phase) => phase.id),
    ["void", "video", "ready"],
  );
  assert.equal(plan.find((phase) => phase.id === "video").ms, null);
  assert.equal(plan.find((phase) => phase.id === "video").cap, 8000);
});

test("没有成片时即使关闭开场也保留名字，避免黑屏", () => {
  const plan = buildPlan({ intro: false, video: null, reducedMotion: false });
  assert.ok(plan.some((phase) => phase.id === "name"));
  assert.ok(plan.some((phase) => phase.id === "signal"));
});

test("减少动态效果时每个已知阶段都不超过上限", () => {
  const plan = buildPlan({ intro: true, video: null, reducedMotion: true });
  for (const phase of plan) {
    if (phase.ms != null) assert.ok(phase.ms <= TIMING.reduced);
  }
});

test("显式影像优先于探测，章节按时间排序", () => {
  const source = resolveVideoSource(
    {
      maxVideoMs: 20000,
      video: {
        src: "assets/custom.mp4",
        chapters: [
          { at: 4, label: "接入" },
          { at: 0, label: "启动" },
          { at: Number.NaN, label: "丢弃" },
        ],
      },
    },
    [{ src: "assets/boot.mp4", ok: true }],
  );
  assert.equal(source.src, "assets/custom.mp4");
  assert.deepEqual(source.chapters, [
    { at: 0, label: "启动" },
    { at: 4, label: "接入" },
  ]);
});

test("未指定影像时采用第一条探测成功的候选", () => {
  const source = resolveVideoSource(
    { video: null, maxVideoMs: 15000 },
    [
      { src: "assets/boot.mp4", ok: false },
      { src: "assets/boot.webm", ok: true },
    ],
  );
  assert.equal(source.src, "assets/boot.webm");
  assert.equal(source.maxMs, 15000);
  assert.deepEqual(source.chapters, []);
});

test("候选都不存在时返回空影像", () => {
  assert.equal(resolveVideoSource({ video: null }, [{ src: "assets/boot.mp4", ok: false }]), null);
});

test("章节跟随播放时间，超前时间仍停在最后一章", () => {
  const chapters = [
    { at: 0, label: "启动" },
    { at: 2, label: "接入" },
    { at: 5, label: "就绪" },
  ];
  assert.equal(chapterAt(chapters, 0).label, "启动");
  assert.equal(chapterAt(chapters, 2).label, "接入");
  assert.equal(chapterAt(chapters, 3.5).label, "接入");
  assert.equal(chapterAt(chapters, 9).label, "就绪");
  assert.equal(chapterAt([], 1), null);
});

test("进度在阶段之间累加，影像用实际播放比例", () => {
  const plan = [
    { id: "void", ms: 100 },
    { id: "video", ms: null, cap: 300 },
    { id: "ready", ms: 100 },
  ];
  assert.equal(trackProgress(plan, "void", 0.5, null), 0.1);
  assert.equal(trackProgress(plan, "video", 0, 0.5), 0.5);
  assert.equal(trackProgress(plan, "ready", 1, null), 1);
});

test("信号文案按比例逐行切换并停在最后一行", () => {
  const labels = ["读取身份", "挂载工具", "打开会话"];
  assert.equal(signalLabel(labels, 0), "读取身份");
  assert.equal(signalLabel(labels, 0.34), "挂载工具");
  assert.equal(signalLabel(labels, 1), "打开会话");
  assert.equal(signalLabel([], 0.5), "");
});

test("减少动态效果的三种策略", () => {
  assert.equal(prefersReduced({ reducedMotion: "always" }, false), true);
  assert.equal(prefersReduced({ reducedMotion: "never" }, true), false);
  assert.equal(prefersReduced({ reducedMotion: "auto" }, true), true);
  assert.equal(prefersReduced({}, false), false);
});
