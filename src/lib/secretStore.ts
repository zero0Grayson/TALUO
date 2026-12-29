/* API Key 存储。
   - Windows 桌面版（Tauri）：系统凭据管理器（Windows Credential Manager，按当前用户加密保存）。
   - Android：Android Keystore 生成的 AES-GCM 密钥加密后，密文存在应用私有 SharedPreferences。
   - 普通浏览器（开发网页）：没有系统安全存储，只能用本机 localStorage，属于明文，仅限本机。
   密钥不会写入接口配置、提示词、导出文件或日志。 */

interface NativeSecretHost {
  FateloomNative?: {
    secretGet?: (name: string) => string | null;
    secretPut?: (name: string, value: string) => boolean;
    secretDelete?: (name: string) => boolean;
    secretGetScoped?: (scope: string, name: string) => string | null;
    secretPutScoped?: (scope: string, name: string, value: string) => boolean;
    secretDeleteScoped?: (scope: string, name: string) => boolean;
  };
  __TAURI_INTERNALS__?: {
    invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
  };
}

export type SecretBackend = 'windows-credential' | 'android-keystore' | 'browser-local';

/** 开发版与分享版使用不同的命名空间，互不读取对方的密钥。 */
export const SECRET_SCOPE = import.meta.env.VITE_FATELOOM_FLAVOR === 'share' ? 'share' : 'dev';
const SECRET_NAME = 'apikey';
const BROWSER_KEY = `fateloom.aiKey.${SECRET_SCOPE}.v1`;

/** 旧版本把密钥只放在 sessionStorage（关闭即丢失）。仅用于一次性迁移。 */
export const LEGACY_SESSION_KEY = 'fateloom.aiKey.v1';

function host(): NativeSecretHost {
  return window as unknown as NativeSecretHost;
}

export function secretBackend(): SecretBackend {
  if (host().FateloomNative?.secretPutScoped || host().FateloomNative?.secretPut) return 'android-keystore';
  if (host().__TAURI_INTERNALS__?.invoke) return 'windows-credential';
  return 'browser-local';
}

/** 读取已保存的密钥；没有返回空字符串；存储不可用时抛出错误（不会误判为“没有密钥”）。 */
export async function readSecret(): Promise<string> {
  const backend = secretBackend();
  if (backend === 'android-keystore') {
    const bridge = host().FateloomNative!;
    const value = bridge.secretGetScoped
      ? bridge.secretGetScoped(SECRET_SCOPE, SECRET_NAME)
      : bridge.secretGet?.(SECRET_NAME);
    if (value === null || value === undefined) throw new Error('无法读取 Android 安全存储。');
    return value.trim();
  }
  if (backend === 'windows-credential') {
    const value = await host().__TAURI_INTERNALS__!.invoke!('secret_get', { scope: SECRET_SCOPE, name: SECRET_NAME });
    return typeof value === 'string' ? value.trim() : '';
  }
  return (window.localStorage.getItem(BROWSER_KEY) ?? '').trim();
}

/** 写入密钥，并立刻读回校验；校验不一致则抛错，调用方不会停用旧存储。 */
export async function writeSecret(value: string): Promise<void> {
  const key = value.trim();
  if (!key) throw new Error('密钥为空。');
  const backend = secretBackend();
  if (backend === 'android-keystore') {
    const bridge = host().FateloomNative!;
    const ok = bridge.secretPutScoped
      ? bridge.secretPutScoped(SECRET_SCOPE, SECRET_NAME, key)
      : bridge.secretPut?.(SECRET_NAME, key);
    if (!ok) throw new Error('无法写入 Android 安全存储。');
  } else if (backend === 'windows-credential') {
    await host().__TAURI_INTERNALS__!.invoke!('secret_put', { scope: SECRET_SCOPE, name: SECRET_NAME, value: key });
  } else {
    window.localStorage.setItem(BROWSER_KEY, key);
  }
  if ((await readSecret()) !== key) throw new Error('密钥写入后校验失败，已保留原有配置。');
}

export async function removeSecret(): Promise<void> {
  const backend = secretBackend();
  if (backend === 'android-keystore') {
    const bridge = host().FateloomNative!;
    if (bridge.secretDeleteScoped) bridge.secretDeleteScoped(SECRET_SCOPE, SECRET_NAME);
    else bridge.secretDelete?.(SECRET_NAME);
  } else if (backend === 'windows-credential') {
    await host().__TAURI_INTERNALS__!.invoke!('secret_delete', { scope: SECRET_SCOPE, name: SECRET_NAME });
  } else {
    window.localStorage.removeItem(BROWSER_KEY);
  }
}

export function readLegacySessionKey(): string {
  try {
    return (window.sessionStorage.getItem(LEGACY_SESSION_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

export function removeLegacySessionKey(): void {
  try {
    window.sessionStorage.removeItem(LEGACY_SESSION_KEY);
  } catch {
    // 浏览器禁用会话存储时无需处理
  }
}

/**
 * 启动时加载密钥并完成旧数据迁移：
 * 1. 先读新的安全存储；有就直接用。
 * 2. 没有但旧 sessionStorage 里有 → 写入新存储 → 读回校验一致 → 才删除旧存储。
 * 3. 任何一步失败：保留旧数据，本次会话仍使用它，并返回提示。
 */
export async function loadApiKeyWithMigration(): Promise<{ key: string; notice: string | null }> {
  let stored = '';
  try {
    stored = await readSecret();
  } catch (error) {
    const legacy = readLegacySessionKey();
    return {
      key: legacy,
      notice: `安全存储暂时不可用（${error instanceof Error ? error.message : '未知原因'}），本次会沿用旧的会话密钥，旧数据未删除。`,
    };
  }
  if (stored) return { key: stored, notice: null };

  const legacy = readLegacySessionKey();
  if (!legacy) return { key: '', notice: null };
  try {
    await writeSecret(legacy);
    removeLegacySessionKey();
    return { key: legacy, notice: '已把旧版本保存的 API 密钥迁移到系统安全存储。' };
  } catch (error) {
    return {
      key: legacy,
      notice: `迁移到安全存储失败（${error instanceof Error ? error.message : '未知原因'}），旧密钥仍保留在本次会话中。`,
    };
  }
}
