/**
 * 正式页面采用的页面布局（同步自用户在布局编辑器 Chrome 本地保存的方案，2026-12-25 19:19）。
 * 主牌桌与 AI 场景共用「桌面布置」的背景，不再各自叠加固定烛火/罗盘装饰。
 * 每个牌阵的单卡微调在 `savedSpreadLayouts.ts` 中，按场景 + 牌阵模板读取。
 */

export interface CoverDecorSpec {
  id: string;
  variant: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  opacity: number;
  z: number;
}

export interface BoxSpec {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const COVER_LAYOUT = {
  decor: [
    { id: 'cv-decor-moon', variant: 'deco_moon', x: 34.817, y: 21.7031, w: 14.5361, h: 25.9227, rot: 0, opacity: 0.9, z: 3 },
    { id: 'cv-decor-candle', variant: 'deco_candle', x: 88.86, y: 28.45, w: 15.7174, h: 24.6087, rot: 17.792, opacity: 0.9, z: 3 },
    { id: 'cv-decor-key', variant: 'deco_key', x: 79.5011, y: 82.1565, w: 12.2609, h: 19.4879, rot: 28.7418, opacity: 0.86, z: 3 },
    { id: 'cv-decor-feather', variant: 'deco_feather', x: 37.3815, y: 74.1855, w: 11.4022, h: 20.5217, rot: 0, opacity: 0.86, z: 3 },
  ] as CoverDecorSpec[],
  mascot: { x: 19.7153, y: 55.7717, w: 27.3001, h: 48.6202, z: 8 },
  title: { x: 58.6154, y: 30.6477, w: 72.2263, h: 17.4741, z: 10 },
  tagline: { x: 58.6154, y: 45.7919, w: 60.5769, h: 6.9896, z: 9 },
  start: { x: 58.6154, y: 64.4309, w: 25.6287, h: 9.7855, z: 12 },
} as const;

// 同步自「方案 A · 修正版.layout.json」（用户保存结果）
// 牌盒：JSON 里 w=17.0109 / h=50.8309 太大；按用户要求「整体缩小一半」并把顶边仍留在右上按钮下方一点点，
// 同时严格按 7:12 原比例（16:9 下 w% = h% × 0.328125）：h=50.8309/2=25.4155，w=25.4155×0.328125=8.3395；
// 中心 y = 原顶边 13.36 + 新高度一半 12.7078 = 26.0678。
const TABLE_SCENE = {
  brand: { x: 19.7713, y: 12.4005, w: 24.723, h: 12.5517 },
  // JSON 原值 x=51.0606/w=43.7408；为避免与左侧品牌/右侧按钮在窄窗口重叠，居中放在品牌与按钮之间并略收窄
  question: { x: 48.05, y: 20.26, w: 29.4, h: 9.6531 },
  nav: { x: 79.47, y: 10.33, w: 31.06, h: 6.2 },
  spread: { x: 50, y: 48.35, w: 48.2391, h: 56.9192 },
  mascot: { x: 87.1902, y: 73.8019, w: 13.6196, h: 24.6957 },
  guide: { x: 66.79, y: 82.5, w: 26.39, h: 6.59 },
  box: { x: 84.6228, y: 26.0678, w: 8.3395, h: 25.4155 },
};

const AI_SCENE = {
  brand: { x: 22.9837, y: 11.6758, w: 28.7022, h: 10.1362 },
  // JSON 原值 x=37.5163/w=56.6522；收窄并置于品牌与按钮之间，避免重叠
  question: { x: 50.64, y: 19.0222, w: 25.0, h: 6.7546 },
  nav: { x: 79.47, y: 10.33, w: 31.06, h: 6.2 },
  spread: { x: 36.4293, y: 47.3716, w: 51.3696, h: 70.3953 },
  mascot: { x: 57.2661, y: 81.419, w: 11.4604, h: 19.6648 },
  guide: { x: 90, y: 16, w: 18, h: 10 },
  box: { x: 84.62, y: 26.0725, w: 8.3395, h: 25.4155 },
};

export const TABLE_LAYOUT = {
  tray: { x: 50, y: 90, w: 88, h: 9.6 },
  empty: { x: 43, y: 46, w: 34, h: 15 },
  // AI 打开时右侧面板（ai-panel）
  aiPanel: { x: 79.0054, y: 62.6232, w: 28, h: 60 },
} as const;

export const SCENE_LAYOUTS = {
  table: TABLE_SCENE,
  ai: AI_SCENE,
} as const;

export type SceneLayout = typeof TABLE_SCENE;

/** 转成 CSS 自定义属性，供 v03.css 定位正式页面元素。 */
export function sceneCssVars(scene: SceneLayout): Record<string, string> {
  return {
    '--brand-x': `${scene.brand.x}%`,
    '--brand-y': `${scene.brand.y}%`,
    '--brand-w': `${scene.brand.w}%`,
    '--brand-h': `${scene.brand.h}%`,
    '--question-x': `${scene.question.x}%`,
    '--question-y': `${scene.question.y}%`,
    '--question-w': `${scene.question.w}%`,
    '--nav-x': `${scene.nav.x}%`,
    '--nav-y': `${scene.nav.y}%`,
    '--spread-x': `${scene.spread.x}%`,
    '--spread-y': `${scene.spread.y}%`,
    '--spread-w': `${scene.spread.w}%`,
    '--spread-h': `${scene.spread.h}%`,
    '--mascot-x': `${scene.mascot.x}%`,
    '--mascot-y': `${scene.mascot.y}%`,
    '--mascot-w': `${scene.mascot.w}%`,
    '--mascot-h': `${scene.mascot.h}%`,
    '--box-x': `${scene.box.x}%`,
    '--box-y': `${scene.box.y}%`,
    '--box-wp': `${scene.box.w}%`,
    '--box-hp': `${scene.box.h}%`,
    // 抽屉打开状态下的牌堆中心 y：盒底再往下 0.39 个盒高（抽屉面板高 78% 盒高，牌堆在面板正中）
    '--drawer-pile-y': `${(scene.box.y + scene.box.h * 0.89).toFixed(3)}%`,
    '--guide-x': `${scene.guide.x}%`,
    '--guide-y': `${scene.guide.y}%`,
    '--guide-w': `${scene.guide.w}%`,
    '--guide-h': `${scene.guide.h}%`,
    '--tray-x': `${TABLE_LAYOUT.tray.x}%`,
    '--tray-w': `${TABLE_LAYOUT.tray.w}%`,
    '--empty-x': `${TABLE_LAYOUT.empty.x}%`,
    '--empty-y': `${TABLE_LAYOUT.empty.y}%`,
    '--empty-w': `${TABLE_LAYOUT.empty.w}%`,
    '--empty-h': `${TABLE_LAYOUT.empty.h}%`,
    '--ai-panel-x': `${TABLE_LAYOUT.aiPanel.x}%`,
    '--ai-panel-y': `${TABLE_LAYOUT.aiPanel.y}%`,
    '--ai-panel-w': `${TABLE_LAYOUT.aiPanel.w}%`,
    '--ai-panel-h': `${TABLE_LAYOUT.aiPanel.h}%`,
  };
}
