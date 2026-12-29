import type { CSSProperties } from 'react';
import type { SavedSlotLayout } from '../data/savedSpreadLayouts';
import type { Spread } from '../data/spreads';
import { computeSpreadSlots, savedSpreadLayoutFor, type SpreadSceneKey } from '../lib/layout';

/**
 * 选择牌阵页面 / 桌面布置编辑器里用的小图预览。
 * 和正式牌桌读同一本账：该牌阵保存过自定义单卡布局（含自定义牌阵）时，小图也按保存的方案显示牌位。
 */
export function SpreadMini({
  spread,
  width = 96,
  height = 68,
  className = '',
  scene = 'table',
  savedLayout,
}: {
  spread: Spread;
  width?: number;
  height?: number;
  className?: string;
  scene?: SpreadSceneKey;
  savedLayout?: SavedSlotLayout[];
}) {
  const layout = savedLayout !== undefined ? savedLayout : savedSpreadLayoutFor(spread.id, scene);
  const { slots } = computeSpreadSlots(spread, width, height, layout, {
    padX: 2,
    padY: 2,
    maxCardW: 11,
    minCardW: 2.5,
    fitMarginX: 1,
    fitMarginY: 2,
  });

  return (
    <div
      className={`spread-mini ${className}`.trim()}
      style={{ width, height }}
      aria-hidden="true"
      data-saved-layout={layout ? 'true' : 'false'}
    >
      {slots.map(({ slot, cx, cy, cardW, cardH, rot, rotated }) => {
        const style: CSSProperties = {
          left: cx,
          top: cy,
          width: cardW,
          height: cardH,
          transform: `translate(-50%, -50%)${rot ? ` rotate(${rot}deg)` : rotated ? ' rotate(90deg)' : ''}`,
          zIndex: rotated ? 2 : 1,
        };
        return <span key={slot.id} className="spread-mini-slot" style={style} />;
      })}
    </div>
  );
}
