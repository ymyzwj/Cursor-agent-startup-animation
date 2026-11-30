/**
 * 开机动画的唯一配置入口。
 * 视频到了之后，把文件放进 assets/boot.mp4（或 .webm），留着 video: null 就会自动接上。
 * 若路径不在候选列表里，或片本身已经是完整开机成片、不需要前面的标记动画，再改下面两项。
 */
export const bootConfig = {
  /** 这段成片本身就是开场，前面不再播标记和名字。 */
  intro: false,

  /** 成片有对白。自动播放被拦住时，点一下再出声。 */
  sound: true,

  /**
   * 显式指定影像。null 表示按 candidates 自动探测。
   * @type {null | {
   *   src: string,
   *   poster?: string,
   *   maxMs?: number,
   *   chapters?: { at: number, label: string }[]
   * }}
   */
  video: {
    src: "assets/boot.mp4",
    maxMs: 16000,
    chapters: [
      { at: 0, label: "欢迎来到我的世界" },
      { at: 2, label: "我是 Grok" },
      { at: 4, label: "新纪元" },
      { at: 7, label: "开始" },
    ],
  },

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
