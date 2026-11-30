/**
 * 开机动画的唯一配置入口。
 * 视频到了之后，把文件放进 assets/boot.mp4（或 .webm），留着 video: null 就会自动接上。
 * 若路径不在候选列表里，或片本身已经是完整开机成片、不需要前面的标记动画，再改下面两项。
 */
export const bootConfig = {
  /** 视频前是否先走标记和名字。成片已包含开场时改为 false。 */
  intro: true,

  /**
   * 显式指定影像。null 表示按 candidates 自动探测。
   * @type {null | {
   *   src: string,
   *   poster?: string,
   *   maxMs?: number,
   *   chapters?: { at: number, label: string }[]
   * }}
   */
  video: null,
  // video: {
  //   src: "assets/boot.mp4",
  //   poster: "assets/boot-poster.jpg",
  //   maxMs: 20000,
  //   chapters: [
  //     { at: 0, label: "启动" },
  //     { at: 3, label: "接入" },
  //   ],
  // },

  /** 单段影像最长播放时间，超时即进入就绪，避免异常片源把开机卡住。 */
  maxVideoMs: 20000,

  /** auto 跟随系统「减少动态效果」；always 永远缩短；never 始终播放完整动画。 */
  reducedMotion: "auto",

  /** 自动探测顺序。先命中的可播放文件会成为影像轨。 */
  candidates: ["assets/boot.mp4", "assets/boot.webm"],

  title: "Grok",
  role: "Cursor Agent",

  labels: {
    mark: "标记",
    name: "识别",
    signal: ["读取身份", "挂载工具", "打开会话"],
    video: "影像",
    gesture: "点击以继续",
    ready: "就绪",
  },
};
