import { useRef, useState } from 'react';
import {
  PROMPT_MAX_CHARS,
  getActiveReadingPrompt,
  getDefaultReadingPrompt,
  isUsingCustomPrompt,
  parsePromptTxt,
  resetReadingPrompt,
  saveCustomReadingPrompt,
} from '../lib/aiPrompt';
import { saveTextFile } from '../lib/fileSave';
import { Icon } from './Art';
import { Modal } from './Modal';

interface PromptEditorProps {
  onBack: () => void;
  onClose: () => void;
  onToast: (text: string) => void;
}

/* 导出只包含提示词本身，绝不包含接口地址、模型或密钥。 */
export function PromptEditor({ onBack, onClose, onToast }: PromptEditorProps) {
  const [saved, setSaved] = useState(() => getActiveReadingPrompt());
  const [text, setText] = useState(saved);
  const [custom, setCustom] = useState(() => isUsingCustomPrompt());
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const dirty = text !== saved;
  const count = [...text].length;
  const overLimit = count > PROMPT_MAX_CHARS;

  const handleSave = () => {
    if (overLimit) {
      setMessage({ kind: 'error', text: `提示词超过 ${PROMPT_MAX_CHARS} 字，请删减后再保存。` });
      return;
    }
    const result = saveCustomReadingPrompt(text);
    if (!result.ok) {
      setMessage({ kind: 'error', text: result.error || '保存失败。' });
      return;
    }
    setSaved(text);
    setCustom(true);
    setMessage({ kind: 'ok', text: '已保存。下一次 AI 解读就会使用这份提示词，重启软件后仍然保留。' });
    onToast('解读提示词已保存');
  };

  const handleCancel = () => {
    setText(saved);
    setMessage({ kind: 'ok', text: '已取消未保存的修改。' });
  };

  const handleReset = () => {
    resetReadingPrompt();
    const def = getDefaultReadingPrompt();
    setText(def);
    setSaved(def);
    setCustom(false);
    setConfirmReset(false);
    setMessage({ kind: 'ok', text: '已恢复为软件内置的默认提示词。' });
    onToast('已恢复默认解读提示词');
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 512 * 1024) {
      setMessage({ kind: 'error', text: '文件太大（超过 512 KB），请确认是纯文本提示词。' });
      return;
    }
    const raw = await file.text();
    const parsed = parsePromptTxt(raw);
    if (!parsed.ok || !parsed.text) {
      setMessage({ kind: 'error', text: parsed.error || '导入失败。' });
      return;
    }
    setText(parsed.text);
    setMessage({ kind: 'ok', text: `已导入「${file.name}」，共 ${[...parsed.text].length} 字。点「保存」后生效。` });
  };

  const handleExport = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    saveTextFile(text, `命运织机-解读提示词-${stamp}.txt`, 'text/plain;charset=utf-8');
    onToast('提示词已导出为 TXT（不含接口地址与密钥）');
  };

  const selectAll = () => {
    areaRef.current?.focus();
    areaRef.current?.select();
  };

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ kind: 'ok', text: '已复制全部提示词到剪贴板。' });
    } catch {
      setMessage({ kind: 'error', text: '浏览器没有允许访问剪贴板，请改用快捷键 Ctrl+C。' });
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const area = areaRef.current;
      if (!area) return;
      const start = area.selectionStart ?? text.length;
      const end = area.selectionEnd ?? text.length;
      setText(text.slice(0, start) + clip + text.slice(end));
    } catch {
      setMessage({ kind: 'error', text: '浏览器没有允许读取剪贴板，请改用快捷键 Ctrl+V 粘贴。' });
    }
  };

  const cutSelection = async () => {
    const area = areaRef.current;
    if (!area) return;
    const start = area.selectionStart ?? 0;
    const end = area.selectionEnd ?? 0;
    if (start === end) return;
    try {
      await navigator.clipboard.writeText(text.slice(start, end));
      setText(text.slice(0, start) + text.slice(end));
    } catch {
      setMessage({ kind: 'error', text: '浏览器没有允许写入剪贴板，请改用快捷键 Ctrl+X 剪切。' });
    }
  };

  const deleteSelection = () => {
    const area = areaRef.current;
    if (!area) return;
    const start = area.selectionStart ?? 0;
    const end = area.selectionEnd ?? 0;
    if (start === end) return;
    setText(text.slice(0, start) + text.slice(end));
  };

  const tryClose = () => {
    if (dirty && !window.confirm('有未保存的修改，确定要放弃并关闭吗？')) return;
    onClose();
  };

  const tryBack = () => {
    if (dirty && !window.confirm('有未保存的修改，确定要放弃并返回设置吗？')) return;
    onBack();
  };

  return (
    <Modal className="sheet-modal settings-modal prompt-modal" labelledBy="prompt-title" testId="prompt-modal" onClose={tryClose}>
      <header className="sheet-head">
        <div>
          <p className="eyebrow">AI SETTINGS · 解读提示词</p>
          <h2 id="prompt-title">解读提示词</h2>
        </div>
        <div className="sheet-head-right">
          <button type="button" className="icon-btn" onClick={tryClose} aria-label="关闭提示词编辑" data-testid="prompt-close">
            <Icon name="close" />
          </button>
        </div>
      </header>

      <div className="settings-body prompt-body">
        <section className="settings-section">
          <p>
            这里编辑 AI 解读的风格与规则。当前使用的是
            <strong>{custom ? '你自定义的版本' : '软件内置的默认版本'}</strong>。
            修改后点「保存」即可生效，不会影响 API 密钥、接口地址与模型。
          </p>
        </section>

        <div className="prompt-toolbar" role="toolbar" aria-label="提示词编辑工具">
          <button type="button" className="btn btn-ghost btn-xs" onClick={selectAll} data-testid="prompt-select-all">全选</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={copyAll} data-testid="prompt-copy">复制</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={cutSelection} data-testid="prompt-cut">剪切</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={pasteFromClipboard} data-testid="prompt-paste">粘贴</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={deleteSelection} data-testid="prompt-delete">删除所选</button>
          <span className="prompt-spacer" />
          <button type="button" className="btn btn-outline btn-xs" onClick={() => fileRef.current?.click()} data-testid="prompt-import">导入 TXT</button>
          <button type="button" className="btn btn-outline btn-xs" onClick={handleExport} data-testid="prompt-export">导出 TXT</button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,text/plain"
            hidden
            data-testid="prompt-file"
            onChange={(event) => {
              void handleImport(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>

        <textarea
          ref={areaRef}
          className="prompt-editor"
          value={text}
          onChange={(event) => setText(event.target.value)}
          spellCheck={false}
          aria-label="解读提示词内容"
          data-testid="prompt-textarea"
        />

        <div className="prompt-meta">
          <span data-testid="prompt-count" className={overLimit ? 'is-over' : ''}>
            当前 {count} 字（上限 {PROMPT_MAX_CHARS} 字）
          </span>
          <span>{dirty ? '有未保存的修改' : '已与保存内容一致'}</span>
        </div>

        {message && (
          <div className={`api-message ${message.kind === 'ok' ? 'is-ok' : 'is-error'}`} role="status" data-testid="prompt-message">
            {message.text}
          </div>
        )}

        <div className="api-actions">
          <button type="button" className="btn btn-gold btn-sm" onClick={handleSave} disabled={!dirty || overLimit} data-testid="prompt-save">
            保存
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleCancel} disabled={!dirty} data-testid="prompt-cancel">
            取消修改
          </button>
          {!confirmReset ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(true)} data-testid="prompt-reset">
              恢复默认
            </button>
          ) : (
            <span className="prompt-confirm" data-testid="prompt-reset-confirm">
              确定用内置默认覆盖你的提示词吗？
              <button type="button" className="btn btn-gold btn-xs" onClick={handleReset} data-testid="prompt-reset-yes">确定恢复</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setConfirmReset(false)} data-testid="prompt-reset-no">再想想</button>
            </span>
          )}
          <span className="api-spacer" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={tryBack} data-testid="prompt-back">返回设置</button>
        </div>
      </div>
    </Modal>
  );
}
