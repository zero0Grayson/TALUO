import { DEFAULT_READING_PROMPT } from '../data/aiPromptDefault';

/* 三者严格分开：
   - 内置默认：DEFAULT_READING_PROMPT（代码里，随版本更新，不会覆盖用户内容）。
   - 用户自定义：localStorage 的 PROMPT_KEY（只有用户点“保存”才写入，点“恢复默认”才删除）。
   - 当前生效：getActiveReadingPrompt()，AI 请求每次都读取它。 */

export const PROMPT_KEY = 'fateloom.aiPrompt.v1';
export const PROMPT_MAX_CHARS = 20000;

export function getDefaultReadingPrompt(): string {
  return DEFAULT_READING_PROMPT;
}

/** 读取用户自定义提示词；没有或无效时返回 null（表示使用内置默认）。 */
export function getCustomReadingPrompt(): string | null {
  try {
    const raw = window.localStorage.getItem(PROMPT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { text?: unknown } | null;
    if (!parsed || typeof parsed.text !== 'string') return null;
    const text = parsed.text.replace(/\r\n/g, '\n');
    return text.trim() ? text : null;
  } catch {
    return null;
  }
}

export function getActiveReadingPrompt(): string {
  return getCustomReadingPrompt() ?? getDefaultReadingPrompt();
}

export function isUsingCustomPrompt(): boolean {
  return getCustomReadingPrompt() !== null;
}

export function saveCustomReadingPrompt(text: string): { ok: boolean; error?: string } {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.trim()) return { ok: false, error: '提示词不能为空。恢复默认请使用「恢复默认」。' };
  if ([...normalized].length > PROMPT_MAX_CHARS) {
    return { ok: false, error: `提示词太长（最多 ${PROMPT_MAX_CHARS} 字）。` };
  }
  try {
    window.localStorage.setItem(PROMPT_KEY, JSON.stringify({ text: normalized, savedAt: Date.now() }));
    return { ok: true };
  } catch {
    return { ok: false, error: '本地存储写入失败，提示词没有保存。' };
  }
}

export function resetReadingPrompt(): void {
  try {
    window.localStorage.removeItem(PROMPT_KEY);
  } catch {
    // 忽略
  }
}

/** 导入 TXT：只接受纯文本，去掉 BOM，统一换行。 */
export function parsePromptTxt(raw: string): { ok: boolean; text?: string; error?: string } {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  if (!text.trim()) return { ok: false, error: '文件内容为空。' };
  if ([...text].length > PROMPT_MAX_CHARS) return { ok: false, error: `文件太长（最多 ${PROMPT_MAX_CHARS} 字）。` };
  if (text.includes('\u0000')) return { ok: false, error: '这不是纯文本 TXT 文件。' };
  return { ok: true, text };
}
