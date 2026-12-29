/**
 * 全局「动效是否应该播放」状态：画面动效开关（设置里控制）且页面可见时才播放动态素材。
 * 关闭动效或页面切到后台 / 最小化时，MotionImage 会把动态图换成静态首帧（暂停解码，省资源）；
 * 重新打开或回到页面时恢复循环播放。
 */
type Listener = () => void;

const SETTINGS_KEY = 'fateloom.settings.v1';

function readStoredMotion(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { motion?: boolean };
        if (parsed && parsed.motion === false) return false;
      }
    }
  } catch {
    // ignore
  }
  return true;
}

let motionEnabled = readStoredMotion();
let pageVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;
let visibilityBound = false;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener());
}

/** 由 App 在设置变化时同步；CSS 的 data-motion 和动态素材共用同一个开关。 */
export function setAnimationMotion(enabled: boolean): void {
  if (motionEnabled === enabled) return;
  motionEnabled = enabled;
  emit();
}

/** 当前是否应该播放动态素材（动效开启 且 页面可见）。 */
export function getAnimationActive(): boolean {
  return motionEnabled && pageVisible;
}

export function subscribeAnimationActive(listener: Listener): () => void {
  listeners.add(listener);
  if (!visibilityBound && typeof document !== 'undefined') {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      const next = document.visibilityState !== 'hidden';
      if (pageVisible !== next) {
        pageVisible = next;
        emit();
      }
    });
  }
  return () => {
    listeners.delete(listener);
  };
}
