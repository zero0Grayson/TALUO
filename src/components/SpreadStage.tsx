import type { CSSProperties, KeyboardEvent } from 'react';
import type { Spread } from '../data/spreads';
import type { SavedSlotLayout } from '../data/savedSpreadLayouts';
import { TAROT_BY_ID } from '../data/tarot';
import { computeSpreadSlots } from '../lib/layout';
import { useElementSize } from '../lib/useElementSize';
import type { CardFlight, DrawnCard } from '../types';
import { TarotCard } from './TarotCard';

interface SpreadStageProps {
  spread: Spread;
  drawn: DrawnCard[];
  selectedSlot: number | null;
  flights: Record<number, CardFlight>;
  interactive: boolean;
  /** 用户在布局编辑器里为当前场景 + 当前牌阵保存的单卡微调（可选） */
  customLayout?: SavedSlotLayout[];
  onSlotClick: (slotIndex: number) => void;
}

export function SpreadStage({
  spread,
  drawn,
  selectedSlot,
  flights,
  interactive,
  customLayout,
  onSlotClick,
}: SpreadStageProps) {
  const { ref, size } = useElementSize<HTMLDivElement>();
  const { cardW: refCardW, cardH: refCardH, slots: layoutSlots } = computeSpreadSlots(
    spread,
    size.width,
    size.height,
    customLayout,
    {
      padX: size.width < 720 ? 10 : 20,
      padY: size.height < 440 ? 24 : 34,
      maxCardW: 204,
      minCardW: 28,
    },
  );

  const cardBySlot = new Map<number, DrawnCard>();
  drawn.forEach((card) => cardBySlot.set(card.slotIndex, card));

  const compactLabels =
    (spread.id === 'moon' && refCardW > 0 && refCardW < 96) ||
    (spread.id === 'celtic' && refCardW > 0 && refCardW < 72);

  const stageStyle = {
    '--card-w': `${refCardW}px`,
    '--card-h': `${refCardH}px`,
  } as CSSProperties;

  return (
    <div
      ref={ref}
      className={`spread-stage ${spread.count >= 10 ? 'is-dense' : ''} ${spread.count >= 12 ? 'is-ultra-dense' : ''} ${
        compactLabels ? 'is-compact-labels' : ''
      }`}
      style={stageStyle}
      data-spread={spread.id}
      data-card-w={Math.round(refCardW)}
      data-card-h={Math.round(refCardH)}
      aria-label={`${spread.name}牌阵`}
    >
      {refCardW > 0 &&
        layoutSlots.map(({ slot, cx, cy, cardW, cardH, rot, rotated }) => {
          const drawnCard = cardBySlot.get(slot.index);
          const card = drawnCard ? TAROT_BY_ID[drawnCard.cardId] : null;
          const flight = drawnCard && card ? flights[slot.index] : undefined;
          const labelPos = slot.labelPos ?? 'top';
          const labelStyle: CSSProperties = {};
          if (labelPos === 'top') {
            labelStyle.bottom = cardH / 2 + (cardW < 74 ? 4 : 6);
          } else {
            labelStyle.top = (rotated ? cardW / 2 : cardH / 2) + (cardW < 74 ? 3 : 5);
          }

          const cardStyle: CSSProperties = {
            '--dx': `${flight?.dx ?? 0}px`,
            '--dy': `${flight?.dy ?? 0}px`,
            '--deal-rot': `${flight?.rot ?? -8}deg`,
            '--deal-scale': `${flight?.scale ?? 0.86}`,
            zIndex: rotated ? 6 : 2 + slot.index,
          } as CSSProperties;
          const anchorStyle = {
            left: cx,
            top: cy,
            '--card-w': `${cardW}px`,
            '--card-h': `${cardH}px`,
          } as CSSProperties;

          const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onSlotClick(slot.index);
            }
          };

          return (
            <div
              key={slot.id}
              className={`slot-anchor ${rotated ? 'is-rotated' : ''} ${
                drawnCard ? 'has-card' : 'is-empty'
              } ${drawnCard && drawnCard.flipped ? 'is-faceup' : ''}`}
              style={anchorStyle}
              data-slot-index={slot.index}
              data-slot-name={slot.name}
            >
              <div
                className="slot-anchor-point"
                data-slot-center={slot.index}
                aria-hidden="true"
              />
              {drawnCard && card ? (
                <div
                  className={`slot-card ${flight ? 'is-fresh' : ''}`}
                  style={cardStyle}
                  data-slot-card={slot.index}
                >
                  <div
                    className={`slot-spin ${rotated ? 'is-rotated' : ''}`}
                    style={!rotated && rot ? { transform: `rotate(${rot}deg)` } : undefined}
                  >
                    <TarotCard
                      card={card}
                      faceUp={drawnCard.flipped}
                      reversed={drawnCard.reversed}
                      selected={selectedSlot === slot.index && drawnCard.flipped}
                      interactive={interactive}
                      onClick={interactive ? () => onSlotClick(slot.index) : undefined}
                      onKeyDown={interactive ? handleKey : undefined}
                      label={
                        drawnCard.flipped
                          ? `第 ${slot.index + 1} 张，${slot.name}：${card.nameZh}${drawnCard.reversed ? '逆位' : '正位'}。点击查看牌义`
                          : `第 ${slot.index + 1} 张，${slot.name}：背面朝上。点击翻开`
                      }
                    />
                  </div>
                </div>
              ) : (
                <div className={`slot-ghost ${rotated ? 'is-rotated' : ''}`} aria-hidden="true">
                  <div className="slot-ghost-inner">
                    <span className="slot-ghost-num">{String(slot.index + 1).padStart(2, '0')}</span>
                    <span className="slot-ghost-diamond" />
                    <span className="slot-ghost-name">{slot.name}</span>
                  </div>
                </div>
              )}
              <div className={`slot-label slot-label--${labelPos}`} style={labelStyle}>
                <span className="slot-label-num">{slot.index + 1}</span>
                <span className="slot-label-name">{slot.name}</span>
              </div>
            </div>
          );
        })}
    </div>
  );
}
