import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Spread, SpreadSlot } from '../data/spreads';
import { TAROT_BY_ID, type TarotCard } from '../data/tarot';
import { aiGreeting } from '../lib/ai';
import type { ChatMessage, DrawnCard, ReadingSession } from '../types';
import { Icon } from './Art';
import { Mascot } from './Mascot';
import { TarotCard as TarotCardView } from './TarotCard';

interface TrayProps {
  session: ReadingSession;
  spread: Spread;
  selected: { drawn: DrawnCard; card: TarotCard; slot: SpreadSlot; meaning: string } | null;
  thinking: boolean;
  complete: boolean;
  chatMode: 'api' | 'local';
  apiModel: string;
  apiFallback: string | null;
  streamingId: string | null;
  onOpenAI: () => void;
  onCloseAI: () => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onShowAll: () => void;
  onStore: () => void;
}

const COMPLETE_PROMPTS = ['为我整体解读这次牌阵', '这次占卜最关键的是什么？', '我接下来可以怎么做？'];

function AssistantMessage({
  message,
  streaming,
  onCopy,
  copied,
}: {
  message: ChatMessage;
  streaming: boolean;
  onCopy: (text: string) => void;
  copied: boolean;
}) {
  return (
    <div className="chat-msg is-assistant" data-source={message.source ?? 'local'}>
      <span className="chat-avatar" aria-hidden="true">
        <Icon name="spark" />
      </span>
      <div className="chat-msg-main">
        <div className="bubble">
          {message.text || (streaming ? '正在思考…' : '')}
          {streaming && <span className="chat-streaming-cursor" aria-hidden="true" />}
        </div>
        {message.text && (
          <div className="chat-msg-tools">
            <button
              type="button"
              className="chat-copy"
              onClick={() => onCopy(message.text)}
              disabled={streaming}
            >
              <Icon name="copy" />
              {copied ? '已复制' : '复制回答'}
            </button>
            {message.source === 'api' && <span className="chat-source-tag">真实模型</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export function Tray({
  session,
  spread,
  selected,
  thinking,
  complete,
  chatMode,
  apiModel,
  apiFallback,
  streamingId,
  onOpenAI,
  onCloseAI,
  onSend,
  onStop,
  onShowAll,
  onStore,
}: TrayProps) {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const stickToBottomRef = useRef(true);
  const prevChatOpenRef = useRef(false);
  const prevMsgCountRef = useRef(0);
  const expandedRef = useRef(false);
  const chatOpenRef = useRef(false);
  const onCloseAIRef = useRef(onCloseAI);
  const touchStateRef = useRef<{
    active: boolean;
    startY: number;
    startScrollTop: number;
    manualStartY: number;
    manualStartScroll: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    nativeMoved: boolean;
    manualActive: boolean;
    rafId: number | null;
  }>({
    active: false,
    startY: 0,
    startScrollTop: 0,
    manualStartY: 0,
    manualStartScroll: 0,
    lastY: 0,
    lastTime: 0,
    velocity: 0,
    nativeMoved: false,
    manualActive: false,
    rafId: null,
  });
  const chatOpen = session.chatOpen;
  const isStreaming = thinking && streamingId !== null;

  expandedRef.current = expanded;
  chatOpenRef.current = chatOpen;
  onCloseAIRef.current = onCloseAI;

  // 清理惯性动画帧
  useEffect(() => {
    return () => {
      const ts = touchStateRef.current;
      if (ts.rafId !== null) {
        cancelAnimationFrame(ts.rafId);
        ts.rafId = null;
      }
    };
  }, []);

  // 支持 Esc 与 Android 返回键：全屏态先退出全屏回到分栏，再按才收起对话窗口
  useEffect(() => {
    const handleBack = () => {
      if (!chatOpenRef.current) return false;
      if (expandedRef.current) {
        setExpanded(false);
        return true;
      }
      onCloseAIRef.current();
      return true;
    };
    const w = window as Window & { __fateloomHandleBack?: () => boolean };
    w.__fateloomHandleBack = handleBack;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && handleBack()) {
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (w.__fateloomHandleBack === handleBack) delete w.__fateloomHandleBack;
    };
  }, []);

  const handleBodyScroll = () => {
    const el = bodyRef.current;
    if (!el) return;
    const ts = touchStateRef.current;
    if (ts.active && !ts.manualActive && Math.abs(el.scrollTop - ts.startScrollTop) > 1) {
      ts.nativeMoved = true;
    }
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  };

  // 兜底触摸滑动（仅当某机型 WebView 原生滚动未响应时才接管，绝不干扰原生滑动）
  useEffect(() => {
    if (!chatOpen) return;
    const el = bodyRef.current;
    if (!el) return;
    const ts = touchStateRef.current;

    const stopInertia = () => {
      if (ts.rafId !== null) {
        cancelAnimationFrame(ts.rafId);
        ts.rafId = null;
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      stopInertia();
      if (el.scrollHeight <= el.clientHeight + 1) {
        ts.active = false;
        return;
      }
      const y = event.touches[0].clientY;
      ts.active = true;
      ts.startY = y;
      ts.startScrollTop = el.scrollTop;
      ts.manualStartY = y;
      ts.manualStartScroll = el.scrollTop;
      ts.lastY = y;
      ts.lastTime = performance.now();
      ts.velocity = 0;
      ts.nativeMoved = false;
      ts.manualActive = false;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!ts.active || event.touches.length !== 1) return;
      const y = event.touches[0].clientY;
      const now = performance.now();
      const deltaFromStart = y - ts.startY;
      const dt = Math.max(1, now - ts.lastTime);
      const dyStep = y - ts.lastY;
      ts.velocity = dyStep / dt;
      ts.lastY = y;
      ts.lastTime = now;

      // 手指向下拖（想往上看历史/开头）时立即停止流式自动贴底
      if (deltaFromStart > 6) {
        stickToBottomRef.current = false;
      }

      if (ts.nativeMoved) return;
      if (!ts.manualActive && Math.abs(el.scrollTop - ts.startScrollTop) > 1) {
        ts.nativeMoved = true;
        return;
      }
      if (el.scrollHeight <= el.clientHeight + 1) return;
      if (!ts.manualActive && Math.abs(deltaFromStart) > 22) {
        // 超过 Android 默认 touch slop 仍未触发原生滚动时才平滑接管
        const maxScroll = el.scrollHeight - el.clientHeight;
        const canMoveDown = deltaFromStart < 0 && el.scrollTop < maxScroll - 1;
        const canMoveUp = deltaFromStart > 0 && el.scrollTop > 1;
        if (!canMoveDown && !canMoveUp) return;
        ts.manualActive = true;
        ts.manualStartY = y;
        ts.manualStartScroll = el.scrollTop;
      }
      if (ts.manualActive) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        const next = Math.max(0, Math.min(maxScroll, ts.manualStartScroll - (y - ts.manualStartY)));
        el.scrollTop = next;
        stickToBottomRef.current = maxScroll - next < 48;
      }
    };

    const onTouchEnd = () => {
      if (!ts.active) return;
      const wasManual = ts.manualActive;
      let v = ts.velocity;
      ts.active = false;
      ts.manualActive = false;
      if (!wasManual || Math.abs(v) < 0.08) return;

      let prevTime = performance.now();
      const step = (now: number) => {
        const dt = Math.min(32, Math.max(1, now - prevTime));
        prevTime = now;
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll <= 0 || Math.abs(v) < 0.03) {
          ts.rafId = null;
          return;
        }
        const next = el.scrollTop - v * dt;
        el.scrollTop = Math.max(0, Math.min(maxScroll, next));
        if (next <= 0 || next >= maxScroll) {
          ts.rafId = null;
          return;
        }
        v *= Math.pow(0.92, dt / 16);
        ts.rafId = requestAnimationFrame(step);
      };
      ts.rafId = requestAnimationFrame(step);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) stickToBottomRef.current = false;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      stopInertia();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [chatOpen]);

  useEffect(() => {
    if (!chatOpen) {
      prevChatOpenRef.current = false;
      prevMsgCountRef.current = session.chat.length;
      stickToBottomRef.current = true;
      setExpanded(false);
      return;
    }
    const el = bodyRef.current;
    const justOpened = !prevChatOpenRef.current;
    const msgCountIncreased = session.chat.length > prevMsgCountRef.current;
    const lastMsg = session.chat[session.chat.length - 1];
    prevChatOpenRef.current = true;
    prevMsgCountRef.current = session.chat.length;

    if (!el) return;
    if (justOpened || (msgCountIncreased && lastMsg?.role === 'user')) {
      stickToBottomRef.current = true;
      requestAnimationFrame(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
      });
    } else if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chatOpen, session.chat.length, thinking, session.chat]);

  useEffect(() => {
    if (chatOpen && window.innerHeight > 560) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 260);
      return () => window.clearTimeout(timer);
    }
  }, [chatOpen]);

  const copyText = (id: string, text: string) => {
    if (!text) return;
    const flagCopied = () => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
    };
    const fallbackCopy = () => {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.width = '1px';
      area.style.height = '1px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, text.length);
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      document.body.removeChild(area);
      return ok;
    };

    if (navigator.clipboard?.writeText) {
      // 先给出“已复制”反馈，剪贴板写入失败时再回退到传统复制方式。
      flagCopied();
      navigator.clipboard.writeText(text).catch(() => {
        if (!fallbackCopy()) {
          setCopiedId((current) => (current === id ? null : current));
        }
      });
    } else if (fallbackCopy()) {
      flagCopied();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || thinking) return;
    stickToBottomRef.current = true;
    onSend(text);
    setInput('');
  };

  const quickPrompts = complete ? COMPLETE_PROMPTS : session.drawn.length === 0 ? ['我该从哪里开始？'] : [];

  if (chatOpen) {
    const lastMessage = session.chat[session.chat.length - 1];
    const latestAssistant = [...session.chat].reverse().find((m) => m.role === 'assistant' && m.text.trim().length > 0) ?? null;
    const latestAssistantStreaming = Boolean(latestAssistant && latestAssistant.id === streamingId);
    const canRegenerate = complete && lastMessage?.role === 'assistant' && !thinking;
    const flippedCards = session.drawn.filter((card) => card.flipped);
    return (
      <section
        className={`tray tray--open ${expanded ? 'tray--expanded' : ''}`}
        data-testid="tray"
        aria-label="AI 解牌对话窗口"
      >
        <button type="button" className="tray-grip" onClick={onCloseAI} aria-label="向下收起重置对话窗口">
          <span />
        </button>
        <div className="chat-head">
          <span className="chat-title-icon" aria-hidden="true">
            <Icon name="spark" />
          </span>
          <div className="chat-title-text">
            <div className="chat-title-row">
              <h2>命运解读</h2>
              <span
                className={`demo-badge ${chatMode === 'api' ? 'is-api' : apiFallback ? 'is-fallback' : ''}`}
                data-testid="ai-demo-badge"
              >
                {chatMode === 'api' ? `真实模型 · ${apiModel}` : '本地演示解读'}
              </span>
            </div>
            <p>
              {spread.name} · {session.question.trim() || '等待你的问题'}
            </p>
          </div>
          <div className="chat-head-actions">
            <button
              type="button"
              className={`btn btn-xs chat-expand-btn ${expanded ? 'btn-gold is-expanded' : 'btn-outline'}`}
              onClick={() => setExpanded((prev) => !prev)}
              data-testid="toggle-ai-fullscreen"
              aria-pressed={expanded}
              title={expanded ? '退出全屏，切回分栏对照' : '全屏阅读解读'}
            >
              <Icon name={expanded ? 'shrink' : 'expand'} />
              <span>{expanded ? '分栏' : '全屏'}</span>
            </button>
            {latestAssistant && (
              <button
                type="button"
                className="btn btn-outline btn-xs chat-head-copy"
                onClick={() => copyText('__latest__', latestAssistant.text)}
                disabled={latestAssistantStreaming}
                data-testid="copy-latest-btn"
                title="复制最新一条解牌回答"
              >
                <Icon name="copy" />
                <span>{copiedId === '__latest__' ? '已复制' : '复制'}</span>
              </button>
            )}
            {canRegenerate && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => onSend('请重新为我整体解读这次牌阵')}
                title="重新生成整体解读"
              >
                <Icon name="refresh" />
                <span>重生成</span>
              </button>
            )}
            {complete && (
              <button type="button" className="btn btn-outline btn-xs" onClick={onStore} data-testid="store-btn">
                <Icon name="check" />
                <span>收纳</span>
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-xs" onClick={onCloseAI} data-testid="close-ai-btn">
              <Icon name="arrowDown" />
              <span>收起</span>
            </button>
          </div>
        </div>
        {expanded && flippedCards.length > 0 && (
          <div className="chat-mini-strip" aria-label="本次已翻开的牌">
            {flippedCards.map((drawn) => {
              const card = TAROT_BY_ID[drawn.cardId];
              const slot = spread.slots[drawn.slotIndex];
              if (!card || !slot) return null;
              return (
                <span key={`${drawn.slotIndex}-${drawn.cardId}`} className="chat-mini-pill">
                  <em>{slot.name}</em>
                  <strong>{card.nameZh}</strong>
                  <small>{drawn.reversed ? '逆' : '正'}</small>
                </span>
              );
            })}
          </div>
        )}
        {chatMode === 'api' ? (
          <p className={`chat-disclaimer ${apiFallback ? 'is-error' : 'is-api'}`} data-testid="ai-disclaimer">
            {apiFallback
              ? `上一次真实模型请求没有成功（${apiFallback}），已自动改用本地演示解读；本地回答不是真实 AI 模型的回答。`
              : `回答来自真实大模型接口（${apiModel}）。API 密钥保存在本机安全存储中，不会写入存档或日志；模型也可能出错，请自行判断。`}
          </p>
        ) : (
          <p className="chat-disclaimer" data-testid="ai-disclaimer">
            未填写 API 密钥时，这里的回答由本地规则根据牌面生成，仅供本地参考，并不是真实 AI 模型的回答；在「设置」里填写接口与密钥后会使用真实模型解读。
          </p>
        )}

        <div className="chat-body-wrap">
          <div className="chat-body" ref={bodyRef} onScroll={handleBodyScroll} data-testid="chat-body">
            <div className="chat-messages">
              {session.chat.length === 0 && (
                <div className="chat-empty">
                  <div className="chat-empty-mascot">
                    <Mascot className="chat-empty-svg" />
                  </div>
                  <p>{aiGreeting(session)}</p>
                </div>
              )}
              {session.chat.map((message) =>
                message.role === 'user' ? (
                  <div key={message.id} className="chat-msg is-user">
                    <div className="bubble">{message.text}</div>
                  </div>
                ) : (
                  <AssistantMessage
                    key={message.id}
                    message={message}
                    streaming={message.id === streamingId}
                    onCopy={(text) => copyText(message.id, text)}
                    copied={copiedId === message.id}
                  />
                ),
              )}
              {thinking && !isStreaming && (
                <div className="chat-msg is-assistant" data-testid="chat-thinking">
                  <span className="chat-avatar" aria-hidden="true">
                    <Icon name="spark" />
                  </span>
                  <div className="bubble typing-bubble" aria-label="正在生成解读">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {quickPrompts.length > 0 && (
          <div className="chat-quick" aria-label="快捷提问">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="quick-chip"
                disabled={thinking}
                onClick={() => onSend(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <form className="chat-composer" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={complete ? '继续追问，例如：这件事我最该留意什么？' : '和引路人聊聊，或先问问下一步怎么做…'}
            maxLength={120}
            data-testid="chat-input"
            aria-label="输入你的追问"
            autoComplete="off"
          />
          {thinking ? (
            <button
              type="button"
              className="btn btn-outline chat-stop"
              onClick={onStop}
              data-testid="chat-stop"
              aria-label="停止生成"
            >
              停止
            </button>
          ) : (
            <button
              type="submit"
              className="btn btn-gold chat-send"
              disabled={!input.trim()}
              data-testid="chat-send"
              aria-label="发送"
            >
              <Icon name="send" />
              <span>发送</span>
            </button>
          )}
        </form>
      </section>
    );
  }

  let title: string;
  let sub: string;
  let positionName: string | null = null;

  if (selected) {
    title = selected.card.nameZh;
    positionName = selected.slot.name;
    sub = `${selected.card.keywords.join(' · ')}｜${selected.meaning}`;
  } else if (complete) {
    title = '牌阵已完整展开';
    sub = '点任意牌面回看牌义，或让 AI 把整幅牌阵的线索织在一起。';
  } else if (session.drawn.length > 0) {
    title = '牌面正在展开';
    sub = '点一张已经翻开的牌，这里会显示它所在的位置与牌义；全部翻开后可以查看完整牌阵。';
  } else if (!session.started) {
    title = '先写下一个问题';
    sub = '点右上角「问卜」，选择主题与牌阵，再开始这一次占卜。';
  } else if (session.phase === 'drawer') {
    title = '抽屉里是这次的牌堆';
    sub = '点抽屉里的这叠牌堆，牌堆会来到桌面中央并自动洗牌，洗好后逐张发到牌阵上。';
  } else if (['deckOut', 'shuffling', 'dealing', 'stowing'].includes(session.phase)) {
    title = session.phase === 'deckOut' ? '牌堆在桌面中央等你' : session.phase === 'dealing' ? '牌正在一张张落下' : '牌堆正在回到抽屉里的牌堆位置';
    sub = '看中哪张牌，等发完翻开后再点它看牌义。';
  } else {
    title = '牌桌已经为你铺好';
    sub = '点右侧牌盒 → 抽屉弹出后点抽屉里的牌堆取出并洗牌，牌会自动逐张发到牌阵。';
  }

  const trumps = selected ? (selected.drawn.reversed ? '逆位' : '正位') : null;

  return (
    <section className="tray tray--closed" data-testid="tray" aria-label="当前牌义与解牌入口">
      <div className="tray-strip">
        <div className="tray-preview">
          {selected ? (
            <div className="tray-mini" aria-hidden="true">
              <TarotCardView
                card={selected.card}
                faceUp
                reversed={selected.drawn.reversed}
                decorative
              />
            </div>
          ) : (
            <div className="tray-emblem" aria-hidden="true">
              <Icon name={complete ? 'star' : session.drawn.length > 0 ? 'cards' : 'hand'} />
            </div>
          )}
          <div className="tray-text">
            <div className="tray-title-row">
              <h2>{title}</h2>
              {positionName && <span className="tray-pos">{positionName}</span>}
              {trumps && (
                <span className={`orient-badge ${selected?.drawn.reversed ? 'is-reversed' : 'is-upright'}`}>
                  {trumps}
                </span>
              )}
            </div>
            <p className="tray-sub">{sub}</p>
          </div>
        </div>
        <div className="tray-actions">
          {complete && (
            <button type="button" className="btn btn-outline btn-sm" onClick={onShowAll} data-testid="show-all-btn">
              <Icon name="cards" />
              全部牌意
            </button>
          )}
          {complete && (
            <button type="button" className="btn btn-outline btn-sm" onClick={onStore} data-testid="store-btn">
              <Icon name="check" />
              收纳并保存
            </button>
          )}
          <button type="button" className="btn btn-gold btn-sm" onClick={onOpenAI} data-testid="open-ai-btn">
            <Icon name="spark" />
            <span>{complete ? (session.chat.length > 0 ? '继续解牌' : 'AI 解牌') : 'AI 解牌'}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
