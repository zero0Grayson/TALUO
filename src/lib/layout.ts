import { CARD_ASPECT, type Spread, type SpreadSlot } from '../data/spreads';
import { SAVED_SPREAD_LAYOUTS, type SavedSlotLayout } from '../data/savedSpreadLayouts';

export interface SlotGeometry {
  slot: SpreadSlot;
  /** 牌位中心在舞台中的横坐标（像素） */
  cx: number;
  /** 牌位中心在舞台中的纵坐标（像素） */
  cy: number;
  rotated: boolean;
}

export interface SpreadGeometry {
  cardW: number;
  cardH: number;
  slots: SlotGeometry[];
}

export interface GeometryOptions {
  padX?: number;
  padY?: number;
  maxCardW?: number;
  minCardW?: number;
}

/**
 * 所有牌阵都由数据坐标驱动：
 * x 以“一张牌的宽度”为单位，y 以“一张牌的高度”为单位。
 * 这里统一算出卡牌尺寸与每个牌位的像素中心，供真实桌面、手册缩略图和桌面编辑器共用。
 */
export function computeSpreadGeometry(
  spread: Spread,
  width: number,
  height: number,
  options: GeometryOptions = {},
): SpreadGeometry {
  const { padX = 18, padY = 28, maxCardW = 200, minCardW = 18 } = options;
  if (width <= 0 || height <= 0) {
    return { cardW: 0, cardH: 0, slots: [] };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const slot of spread.slots) {
    const cx = slot.x;
    const cy = slot.y * CARD_ASPECT;
    const rotated = slot.rotate === 90;
    const hx = rotated ? CARD_ASPECT / 2 : 0.5;
    const hy = rotated ? 0.5 : CARD_ASPECT / 2;
    minX = Math.min(minX, cx - hx);
    maxX = Math.max(maxX, cx + hx);
    minY = Math.min(minY, cy - hy);
    maxY = Math.max(maxY, cy + hy);
  }

  const unitW = maxX - minX;
  const unitH = maxY - minY;
  const fitW = Math.max(0, width - padX * 2) / unitW;
  const fitH = Math.max(0, height - padY * 2) / unitH;
  const cardW = Math.max(minCardW, Math.min(fitW, fitH, maxCardW));
  const cardH = cardW * CARD_ASPECT;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  return {
    cardW,
    cardH,
    slots: spread.slots.map((slot) => ({
      slot,
      cx: width / 2 + (slot.x - midX) * cardW,
      cy: height / 2 + (slot.y * CARD_ASPECT - midY) * cardW,
      rotated: slot.rotate === 90,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* 带“保存的单卡微调”的牌位计算：正式牌桌 / 牌位虚影预览 / 牌阵缩略图共用   */
/* ------------------------------------------------------------------ */

export type SpreadSceneKey = 'table' | 'ai';

/** 取某个场景 + 牌阵模板保存的单卡微调（没有则返回 undefined）。自定义牌阵 ID 也走同一本账。 */
export function savedSpreadLayoutFor(spreadId: string, scene: SpreadSceneKey): SavedSlotLayout[] | undefined {
  const list = SAVED_SPREAD_LAYOUTS[scene]?.[spreadId];
  return list && list.length > 0 ? list : undefined;
}

const CARD_RATIO = 7 / 12;

/** 在给定盒子里按 7:12 原比例完整放下：不拉伸、不裁切。 */
export function fitCardToRatio(w: number, h: number): { cardW: number; cardH: number } {
  if (w <= 0 || h <= 0) return { cardW: w, cardH: h };
  let cardW = w;
  let cardH = cardW / CARD_RATIO;
  if (cardH > h) {
    cardH = h;
    cardW = cardH * CARD_RATIO;
  }
  return { cardW, cardH };
}

export interface SpreadSlotLayout {
  slot: SpreadSlot;
  cx: number;
  cy: number;
  cardW: number;
  cardH: number;
  rot: number;
  rotated: boolean;
}

export interface ComputeSlotsOptions extends GeometryOptions {
  /** 保存的微调布局贴边时留出的安全边距（像素）；不传则用正式牌桌的默认值 */
  fitMarginX?: number;
  fitMarginY?: number;
}

/**
 * 计算牌位几何：
 * - 有保存的单卡微调（savedLayouts.ts 里按场景 + 牌阵模板保存的 dx/dy/sw/sh/rot）就按微调展开，和正式牌桌完全一致；
 * - 没有保存微调就用牌阵模板 / 自定义牌阵自己的坐标（computeSpreadGeometry）。
 * 所有牌都保持 7:12 原比例（宽:高），只在盒子内等比缩放、不拉伸。
 */
export function computeSpreadSlots(
  spread: Spread,
  width: number,
  height: number,
  savedLayout?: SavedSlotLayout[] | null,
  options: ComputeSlotsOptions = {},
): { cardW: number; cardH: number; slots: SpreadSlotLayout[]; usedSaved: boolean } {
  const { fitMarginX = 2, fitMarginY, ...geoOptions } = options;
  const geo = computeSpreadGeometry(spread, width, height, geoOptions);
  const saved =
    savedLayout && savedLayout.length === spread.slots.length
      ? [...savedLayout].sort((a, b) => a.slotIndex - b.slotIndex)
      : null;
  const valid =
    saved &&
    new Set(saved.map((item) => item.slotIndex)).size === spread.slots.length &&
    saved.every((item) => item.slotIndex >= 0 && item.slotIndex < spread.slots.length);

  // 若保存的微调刚好压到舞台边缘，按比例轻缩一点保证完整显示（与正式牌桌的处理一致）。
  let fitted: SavedSlotLayout[] | null = valid ? saved : null;
  if (fitted && width > 0 && height > 0) {
    const marginX = fitMarginX;
    const marginY = fitMarginY ?? Math.min(34, Math.max(24, height * 0.045));
    let maxX = 0;
    let maxY = 0;
    for (const item of fitted) {
      const rotated = Math.abs((item.rot || 0) % 180) === 90;
      const w = item.sw * width;
      const h = item.sh * height;
      const hx = rotated ? h / 2 : w / 2;
      const hy = rotated ? w / 2 : h / 2;
      maxX = Math.max(maxX, Math.abs(item.dx * width) + hx);
      maxY = Math.max(maxY, Math.abs(item.dy * height) + hy);
    }
    const fit = Math.min(1, (width / 2 - marginX) / Math.max(1, maxX), (height / 2 - marginY) / Math.max(1, maxY));
    if (fit < 1 && fit > 0.6) {
      fitted = fitted.map((item) => ({
        ...item,
        dx: item.dx * fit,
        dy: item.dy * fit,
        sw: item.sw * fit,
        sh: item.sh * fit,
      }));
    }
  }

  const slots: SpreadSlotLayout[] = fitted
    ? fitted.map((item) => {
        const slot = spread.slots[item.slotIndex];
        const rot = item.rot || 0;
        const { cardW, cardH } = fitCardToRatio(item.sw * width, item.sh * height);
        return {
          slot,
          cx: width / 2 + item.dx * width,
          cy: height / 2 + item.dy * height,
          cardW,
          cardH,
          rot,
          rotated: Math.abs(rot % 180) === 90,
        };
      })
    : geo.slots.map(({ slot, cx, cy, rotated }) => ({
        slot,
        cx,
        cy,
        cardW: geo.cardW,
        cardH: geo.cardH,
        rot: rotated ? 90 : 0,
        rotated,
      }));

  return {
    cardW: slots[0]?.cardW ?? geo.cardW,
    cardH: slots[0]?.cardH ?? geo.cardH,
    slots,
    usedSaved: Boolean(fitted),
  };
}
