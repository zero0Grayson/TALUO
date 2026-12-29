import { useLayoutEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { Phase } from '../types';
import { useDecks } from './DeckProvider';
import { MotionImage } from './MotionImage';

interface TableDeckProps {
  phase: Phase;
  remaining: number;
  total: number;
  drawnCount: number;
  /** 当前牌阵的牌宽（像素）：取出的牌堆要和发到牌位上的牌差不多大 */
  cardWidth: number;
  onShuffle: () => void;
}

const DECK_PHASES: Phase[] = ['deckOut', 'shuffling', 'dealing', 'stowing'];

interface StowTarget {
  left: number;
  top: number;
  scale: number;
}

/**
 * 目标位置 = 「抽屉打开状态下的牌堆位置」：
 * 抽屉面板在盒底下方、高度为盒高的 78%，牌堆位于面板正中；不再是牌盒本体的中心。
 */
function measureStowTarget(dealW: number): StowTarget | null {
  const boxEl = document.querySelector('[data-testid="card-box"]');
  const layerEl = document.querySelector('.deal-deck-layer');
  if (!boxEl || !layerEl) return null;
  const boxRect = boxEl.getBoundingClientRect();
  const layerRect = layerEl.getBoundingClientRect();
  const cx = boxRect.left + boxRect.width / 2;
  const cy = boxRect.bottom + boxRect.height * 0.78 * 0.5;
  const miniW = boxRect.width * 0.94 * 0.72; // 抽屉里牌堆的宽度
  const scale = Math.min(0.9, Math.max(0.1, miniW / Math.max(1, dealW)));
  return { left: cx - layerRect.left, top: cy - layerRect.top, scale: Number(scale.toFixed(4)) };
}

/** 桌面中央 / 左下角的可交互牌堆：点一下洗牌，随后自动逐张发牌；发完剩下的牌堆飞回打开的抽屉牌堆位置。 */
export function TableDeck({ phase, remaining, total, drawnCount, cardWidth, onShuffle }: TableDeckProps) {
  const { activeDeck } = useDecks();
  const dealW = Math.max(48, Math.min(224, cardWidth || 120));
  const [stowTarget, setStowTarget] = useState<StowTarget | null>(null);

  useLayoutEffect(() => {
    if (phase !== 'stowing') {
      setStowTarget(null);
      return;
    }
    setStowTarget(measureStowTarget(dealW));
  }, [phase, dealW]);

  if (!DECK_PHASES.includes(phase)) return null;

  const clickable = phase === 'deckOut';
  const busy = phase === 'shuffling';
  const stackLayers = [3, 2, 1, 0];
  const deckStyle = { '--deal-w': `${dealW}px` } as CSSProperties;
  // 收纳（stowing）时用实测像素定位到抽屉里的牌堆位置，保证和抽屉打开后的牌堆完全重合
  const stowStyle: CSSProperties | undefined =
    phase === 'stowing' && stowTarget
      ? {
          left: `${stowTarget.left}px`,
          top: `${stowTarget.top}px`,
          transform: `translate(-50%, -50%) scale(${stowTarget.scale})`,
        }
      : undefined;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (clickable && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onShuffle();
    }
  };

  return (
    <div className="deal-deck-layer" aria-live="off">
      <div className={`deal-deck deal-deck--${phase}`} data-testid="deal-deck-wrap" style={{ ...deckStyle, ...stowStyle }}>
        <div
          className={`deal-stack ${clickable ? 'is-clickable' : ''} ${busy ? 'is-shuffling' : ''}`}
          data-testid="deck-stack"
          role={clickable ? 'button' : undefined}
          tabIndex={clickable ? 0 : -1}
          aria-label={
            clickable
              ? `牌堆，${total} 张，点击洗牌并按牌阵发牌`
              : phase === 'shuffling'
                ? '正在洗牌'
                : phase === 'dealing'
                  ? `正在发牌，剩余 ${remaining} 张`
                  : '牌堆正在回到抽屉里的牌堆位置'
          }
          onClick={clickable ? onShuffle : undefined}
          onKeyDown={handleKeyDown}
        >
          {stackLayers.map((layer) => (
            <div
              key={layer}
              className="deal-layer"
              style={{
                transform: `translate(${layer * 1.8}px, ${-layer * 2}px) rotate(${layer * -0.7}deg)`,
              }}
            >
              <MotionImage src={activeDeck.backSrc} alt="" draggable={false} />
            </div>
          ))}
          {clickable && <span className="deck-pulse" aria-hidden="true" />}
        </div>

        {busy && (
          <div className="shuffle-stage" aria-hidden="true">
            {[0, 1, 2].map((pile) => (
              <div key={pile} className={`shuffle-pile shuffle-pile--${pile}`}>
                {[2, 1, 0].map((layer) => (
                  <MotionImage
                    key={layer}
                    src={activeDeck.backSrc}
                    alt=""
                    draggable={false}
                    style={{ transform: `translate(${layer * 1.5}px, ${-layer * 1.6}px)` }}
                  />
                ))}
              </div>
            ))}
            <div className="shuffle-glimmer" />
          </div>
        )}

        <div className="deal-caption" data-testid="deck-caption">
          {phase === 'deckOut' && (
            <>
              <strong>点一下牌堆 · 洗牌</strong>
              <span>洗牌后会自动逐张发到牌阵上</span>
            </>
          )}
          {phase === 'shuffling' && (
            <>
              <strong>洗牌中…</strong>
              <span>牌序正在真实交错</span>
            </>
          )}
          {phase === 'dealing' && (
            <>
              <strong>发牌中 {drawnCount} / {total}</strong>
              <span>余 {remaining} 张</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
