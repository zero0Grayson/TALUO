import type { KeyboardEvent } from 'react';
import type { Phase } from '../types';
import { useDecks } from './DeckProvider';
import { MotionImage } from './MotionImage';

interface CardBoxProps {
  phase: Phase;
  /** 关闭状态点击牌盒：打开抽屉 */
  onOpen: () => void;
  /** 抽屉打开状态点击抽屉里的牌堆：取出并开始洗牌 */
  onTakeOut: () => void;
}

const DRAWER_PHASES: Phase[] = ['drawer', 'deckOut', 'shuffling', 'dealing', 'stowing', 'returning'];
/** 牌堆已经离开抽屉（正在桌面被洗/发）的阶段：抽屉里不再显示牌堆 */
const DECK_OUT_PHASES: Phase[] = ['deckOut', 'shuffling', 'dealing'];

/**
 * 牌盒（正式美术图版，7:12 原比例）：
 * 关闭 → 点盒身，抽屉从下方拉出，牌堆随抽屉一起出现；
 * 抽屉打开 → 只有抽屉里的牌堆可以点（点盒身不再响应），点击后牌堆被取到桌面并洗牌；
 * 发完牌 / 收纳时，牌堆飞回「抽屉打开状态下的牌堆位置」，再跟着抽屉一起合上。
 */
export function CardBox({ phase, onOpen, onTakeOut }: CardBoxProps) {
  const { activeDeck } = useDecks();
  const drawerOpen = DRAWER_PHASES.includes(phase);
  // 抽屉里是否显示牌堆：取牌后（deckOut/shuffling/dealing）暂时消失，发完牌/收纳时再回到抽屉原位
  const deckInDrawer = !DECK_OUT_PHASES.includes(phase);
  const canOpen = phase === 'closed';
  const canTakeOut = phase === 'drawer';
  const inviting = phase === 'closed';

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen();
    }
  };

  return (
    <div
      className={`card-box card-box--top ${drawerOpen ? 'is-open' : 'is-closed'} ${
        deckInDrawer ? 'has-deck-inside' : ''
      } ${inviting ? 'is-inviting' : ''} ${phase === 'returning' ? 'is-returning' : ''}`}
      data-testid="card-box"
      data-phase={phase}
      data-drawer={drawerOpen ? 'open' : 'closed'}
      role={canOpen ? 'button' : undefined}
      tabIndex={canOpen ? 0 : -1}
      aria-label={
        phase === 'closed'
          ? '打开牌盒'
          : drawerOpen
            ? '牌盒（抽屉打开）'
            : '牌盒（关闭）'
      }
      aria-expanded={drawerOpen}
      onClick={canOpen ? onOpen : undefined}
      onKeyDown={canOpen ? handleKey : undefined}
    >
      <div className="box-stage">
        <span className="box-aura" aria-hidden="true" />
        <div className="box-drawer-panel" data-testid="box-drawer-panel">
          <img className="box-drawer-art" src="/assets/art/box-drawer.png" alt="" draggable={false} aria-hidden="true" />
          <div
            className={`box-mini-deck ${deckInDrawer ? 'is-visible' : 'is-gone'} ${canTakeOut ? 'is-actionable' : ''}`}
            data-testid="box-mini-deck"
            role={canTakeOut ? 'button' : undefined}
            tabIndex={canTakeOut ? 0 : -1}
            aria-label={canTakeOut ? '抽屉里的牌堆：点一下取出并洗牌' : undefined}
            aria-hidden={canTakeOut ? undefined : true}
            onClick={
              canTakeOut
                ? (e) => {
                    e.stopPropagation();
                    onTakeOut();
                  }
                : undefined
            }
            onKeyDown={
              canTakeOut
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onTakeOut();
                    }
                  }
                : undefined
            }
          >
            {[2, 1, 0].map((layer) => (
              <MotionImage
                key={layer}
                className="box-mini-card"
                src={activeDeck.backSrc}
                alt=""
                draggable={false}
                style={{
                  transform: `translate(-50%, -50%) translate(${layer * 3}px, ${-layer * 2.4}px) rotate(${
                    layer === 0 ? 0 : layer === 1 ? 2.5 : -2
                  }deg)`,
                  zIndex: 3 - layer,
                }}
              />
            ))}
            {canTakeOut && <span className="box-deck-pulse" aria-hidden="true" />}
          </div>
        </div>
        <div className="box-closed-frame" aria-hidden="true">
          <img className="box-art box-art--closed" src="/assets/art/box-closed.png" alt="" draggable={false} />
        </div>
        <div className="box-sparkles" aria-hidden="true">
          <span className="box-spark box-spark--a" />
          <span className="box-spark box-spark--b" />
          <span className="box-spark box-spark--c" />
        </div>
      </div>
    </div>
  );
}
