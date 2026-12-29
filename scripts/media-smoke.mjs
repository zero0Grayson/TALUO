import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright-core';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tarot-media-'));
const SHOT = 'C:/Users/Administrator/DevToolbox/preview';

/* ---------------- 生成测试用 2 帧 GIF（循环次数 = 1：只播一次） ---------------- */
function u16le(n) { return [n & 0xff, (n >> 8) & 0xff]; }
function packGifCodes(codes) {
  const bytes = []; let acc = 0; let bits = 0;
  for (const c of codes) {
    acc |= c << bits; bits += 3;
    while (bits >= 8) { bytes.push(acc & 0xff); acc >>= 8; bits -= 8; }
  }
  if (bits > 0) bytes.push(acc & 0xff);
  return bytes;
}
function makeGif({ loop = 1, frames = 2, size = 8 } = {}) {
  const out = [];
  const push = (...b) => out.push(...b);
  push(...'GIF89a'.split('').map((c) => c.charCodeAt(0)));
  push(...u16le(size), ...u16le(size), 0x80, 0, 0);
  push(255, 0, 0, 0, 0, 255); // 全局色表：红 / 蓝
  if (loop !== null) push(0x21, 0xff, 0x0b, ...'NETSCAPE2.0'.split('').map((c) => c.charCodeAt(0)), 0x03, 0x01, ...u16le(loop), 0x00);
  for (let f = 0; f < frames; f += 1) {
    push(0x21, 0xf9, 0x04, 0x04, 10, 0, 0x00, 0x00);
    push(0x2c, 0, 0, 0, 0, ...u16le(size), ...u16le(size), 0x00);
    push(2);
    const codes = [];
    for (let i = 0; i < size * size; i += 1) {
      const color = (f === 0 && i > (size * size) / 2) ? 1 : 0; // 两帧像素不同
      codes.push(4, color, 4);
    }
    codes.push(5);
    const data = packGifCodes(codes);
    push(data.length, ...data, 0x00);
  }
  push(0x3b);
  return Buffer.from(out);
}
function gifLoopCount(buf) {
  const idx = buf.indexOf(Buffer.from('NETSCAPE2.0', 'ascii'));
  if (idx < 0) return null;
  return buf[idx + 13] | (buf[idx + 14] << 8);
}
const gifLoopPath = path.join(TMP, 'anim-loop-once.gif');
const gifBuf = makeGif({ loop: 1 });
fs.writeFileSync(gifLoopPath, gifBuf);
console.log('gif bytes=', gifBuf.length, 'loopCount(original)=', gifLoopCount(gifBuf));

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => { pageErrors.push(e.message); console.log('PAGEERROR', e.message); });
page.on('console', (m) => { if (m.type() === 'error') { pageErrors.push(m.text()); console.log('CONSOLE', m.text()); } });
let passed = 0;
let failed = 0;
const failures = [];
const check = (cond, msg) => {
  if (cond) {
    passed += 1;
    console.log('PASS', msg);
  } else {
    failed += 1;
    failures.push(msg);
    console.log('FAIL', msg);
  }
};

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.clear(); } catch {} });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('[data-testid="cover-start"]');
await page.locator('[data-testid="cover-start"]').click();
await page.waitForSelector('[data-testid="table-screen"]');

// 0. 验证测试用 GIF 合法
const gifInfo = await page.evaluate(async (b64) => {
  const bin = atob(b64); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  try {
    const dec = new ImageDecoder({ data: bytes.buffer, type: 'image/gif' });
    const track = await dec.tracks.ready;
    const sel = dec.tracks.selectedTrack;
    const f0 = await dec.decode({ frameIndex: 0 });
    const out = { animated: sel.animated, frames: sel.frameCount, w: f0.image.displayWidth, h: f0.image.displayHeight };
    f0.image.close(); dec.close(); return out;
  } catch (e) { return { error: String(e) }; }
}, gifBuf.toString('base64'));
console.log('GIF ImageDecoder:', JSON.stringify(gifInfo));

/* ---------------- 浏览器内拼一个 2 帧动画 WebP（ANIM loop=1） ---------------- */
const animWebpB64 = await page.evaluate(async () => {
  const ascii = (s) => Array.from(s, (c) => c.charCodeAt(0));
  const u32 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  const chunk = (id, payload) => [...ascii(id), ...u32(payload.length), ...payload, ...(payload.length & 1 ? [0] : [])];
  const c = document.createElement('canvas'); c.width = 8; c.height = 8;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#cc3344'; ctx.fillRect(0, 0, 8, 8);
  const still = atob(c.toDataURL('image/webp').split(',')[1]);
  const sb = new Uint8Array(still.length); for (let i = 0; i < still.length; i += 1) sb[i] = still.charCodeAt(i);
  const frameChunks = [];
  let i = 12;
  while (i + 8 <= sb.length) {
    const id = String.fromCharCode(sb[i], sb[i + 1], sb[i + 2], sb[i + 3]);
    const sz = sb[i + 4] | (sb[i + 5] << 8) | (sb[i + 6] << 16) | (sb[i + 7] << 24);
    if (id === 'VP8 ' || id === 'VP8L' || id === 'ALPH') {
      const end = Math.min(sb.length, i + 8 + sz + (sz & 1));
      for (let k = i; k < end; k += 1) frameChunks.push(sb[k]);
    }
    i += 8 + sz + (sz & 1);
  }
  const vp8x = chunk('VP8X', [0x02, 0, 0, 0, 7, 0, 0, 7, 0, 0]);
  const anim = chunk('ANIM', [0, 0, 0, 0, 1, 0]);
  const mkAnmf = (dur) => {
    const hdr = [0, 0, 0, 0, 0, 0, 7, 0, 0, 7, 0, 0, dur & 0xff, (dur >> 8) & 0xff, (dur >> 16) & 0xff, 0x02];
    return chunk('ANMF', [...hdr, ...frameChunks]);
  };
  const body = [...ascii('WEBP'), ...vp8x, ...anim, ...mkAnmf(80), ...mkAnmf(120)];
  const riff = [...ascii('RIFF'), ...u32(body.length), ...body];
  let bin = ''; for (const b of riff) bin += String.fromCharCode(b);
  const b64 = btoa(bin);
  try {
    const bytes = new Uint8Array(riff);
    const dec = new ImageDecoder({ data: bytes.buffer, type: 'image/webp' });
    await dec.tracks.ready;
    const sel = dec.tracks.selectedTrack;
    const f0 = await dec.decode({ frameIndex: 0 });
    const info = { animated: sel.animated, frames: sel.frameCount, w: f0.image.displayWidth, h: f0.image.displayHeight };
    f0.image.close(); dec.close();
    return { b64, info };
  } catch (e) { return { b64, error: String(e) }; }
});
console.log('ANIM WEBP:', JSON.stringify(animWebpB64.info || animWebpB64.error));
const webpLoopPath = path.join(TMP, 'anim-loop-once.webp');
if (animWebpB64.b64) fs.writeFileSync(webpLoopPath, Buffer.from(animWebpB64.b64, 'base64'));
function webpLoopCount(buf) {
  const idx = buf.indexOf(Buffer.from('ANIM', 'ascii'));
  if (idx < 0 || idx + 14 > buf.length) return null;
  return buf[idx + 12] | (buf[idx + 13] << 8);
}
console.log('webp loopCount(original)=', webpLoopCount(fs.readFileSync(webpLoopPath)));

/* ---------------- 1. 在桌面布置编辑器上传 GIF 桌布 + 两个 GIF 装饰 ---------------- */
await page.locator('[data-testid="nav-editor"]').click();
await page.waitForSelector('[data-testid="editor-screen"]');
await page.locator('.tray-tab', { hasText: '桌布' }).click();
await page.locator('[data-testid="bg-file-input"]').setInputFiles(gifLoopPath);
await page.waitForSelector('.editor-scene .custom-bg-img');
await page.waitForFunction(() => document.querySelector('.editor-scene .custom-bg-img')?.getAttribute('data-motion-image') === 'playing', null, { timeout: 8000 });
const bgInfo = await page.evaluate(() => {
  const img = document.querySelector('.editor-scene .custom-bg-img');
  return { srcHead: img.src.slice(0, 30), state: img.getAttribute('data-motion-image'), nw: img.naturalWidth, nh: img.naturalHeight, complete: img.complete };
});
console.log('EDITOR bg playing:', JSON.stringify(bgInfo));
check(bgInfo.state === 'playing' && bgInfo.srcHead.startsWith('data:image/gif'), '上传 GIF 桌布：动效开时播放循环版');

// 上传两个自定义 GIF 装饰（同时播放）
await page.locator('.tray-tab', { hasText: '我的装饰' }).click();
await page.locator('[data-testid="custom-file-input"]').setInputFiles(gifLoopPath);
await page.waitForTimeout(400);
await page.locator('[data-testid="custom-file-input"]').setInputFiles(gifLoopPath);
await page.waitForTimeout(600);
const decoInfo = await page.evaluate(() => [...document.querySelectorAll('.editor-deco img')].map((img) => ({
  cls: img.className, state: img.getAttribute('data-motion-image'), srcHead: img.src.slice(0, 22), nw: img.naturalWidth, nh: img.naturalHeight,
})));
console.log('EDITOR deco imgs:', JSON.stringify(decoInfo));
check(decoInfo.filter((d) => d.state === 'playing').length >= 2 && decoInfo.filter((d) => d.state === 'playing').every((d) => d.nw > 0), '两个动态装饰同时播放且已加载');

// 保存退出，到 localStorage 里检查保存下来的 GIF 已被改成无限循环
await page.screenshot({ path: path.join(SHOT, 'tarot-media-editor-gif.png') });
await page.locator('[data-testid="editor-save-exit"]').click();
await page.waitForSelector('[data-testid="table-screen"]');
await page.waitForTimeout(800);
const storedBgLoop = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('fateloom.layouts.v1') || '{}');
  const scheme = raw.schemes?.find((s) => s.id === raw.activeSchemeId) || raw.schemes?.[0];
  const src = scheme?.background?.src || '';
  const b64 = src.split(',')[1] || '';
  const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return { mime: src.slice(0, 22), bytes: Array.from(bytes) };
});
const storedBuf = Buffer.from(storedBgLoop.bytes);
console.log('stored bg mime=', storedBgLoop.mime, 'loopCount(patched)=', gifLoopCount(storedBuf));
check(gifLoopCount(storedBuf) === 0, '导入时已把 GIF 的循环次数从 1 改成 0（无限循环）');

const tableInfo = await page.evaluate(() => ({
  bg: (() => { const i = document.querySelector('.table-deco-layer') ? document.querySelector('.table-bg .custom-bg-img') : null; return i ? { state: i.getAttribute('data-motion-image'), nw: i.naturalWidth, srcHead: i.src.slice(0, 22) } : null; })(),
  decos: [...document.querySelectorAll('.table-deco img')].map((i) => ({ state: i.getAttribute('data-motion-image'), nw: i.naturalWidth, srcHead: i.src.slice(0, 22) })),
}));
console.log('TABLE playing:', JSON.stringify(tableInfo));
check(tableInfo.bg?.state === 'playing' && tableInfo.bg.nw > 0 && tableInfo.decos.filter((d) => d.state === 'playing').length >= 2, '牌桌背景 + 两个装饰同时循环播放');
await page.screenshot({ path: path.join(SHOT, 'tarot-media-table-playing.png') });

/* ---------------- 2. 关闭动效 → 静态首帧；重开 → 恢复播放 ---------------- */
await page.locator('[data-testid="nav-settings"]').click();
await page.waitForSelector('[data-testid="motion-switch"]');
await page.locator('[data-testid="motion-switch"]').click();
await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-motion') === 'off');
await page.waitForFunction(() =>
  document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'still' &&
  [...document.querySelectorAll('.table-deco img')].every((i) => i.getAttribute('data-motion-image') === 'still'),
null, { timeout: 8000 });
const stillInfo = await page.evaluate(() => ({
  bg: (() => { const i = document.querySelector('.table-bg .custom-bg-img'); return { state: i.getAttribute('data-motion-image'), nw: i.naturalWidth, nh: i.naturalHeight, complete: i.complete, srcHead: i.src.slice(0, 24) }; })(),
  decos: [...document.querySelectorAll('.table-deco img')].map((i) => ({ state: i.getAttribute('data-motion-image'), nw: i.naturalWidth, nh: i.naturalHeight, complete: i.complete, srcHead: i.src.slice(0, 24) })),
}));
console.log('STILL (motion off):', JSON.stringify(stillInfo));
check(stillInfo.bg.state === 'still' && stillInfo.bg.nw > 0 && stillInfo.bg.complete && stillInfo.bg.srcHead.startsWith('data:image/webp'), '关闭动效：背景显示静态首帧（WebP）且不空白');
check(stillInfo.decos.length >= 2 && stillInfo.decos.every((d) => d.state === 'still' && d.nw > 0 && d.complete), '关闭动效：两个装饰都显示静态首帧且不空白');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(SHOT, 'tarot-media-table-still.png') });

await page.locator('[data-testid="nav-settings"]').click();
await page.waitForSelector('[data-testid="motion-switch"]');
await page.locator('[data-testid="motion-switch"]').click();
await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-motion') === 'on');
await page.waitForFunction(() => document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'playing', null, { timeout: 8000 });
const replayInfo = await page.evaluate(() => ({
  bg: { state: document.querySelector('.table-bg .custom-bg-img').getAttribute('data-motion-image'), srcHead: document.querySelector('.table-bg .custom-bg-img').src.slice(0, 22), nw: document.querySelector('.table-bg .custom-bg-img').naturalWidth },
  decosPlaying: [...document.querySelectorAll('.table-deco img')].filter((i) => i.getAttribute('data-motion-image') === 'playing').length,
}));
console.log('REPLAY:', JSON.stringify(replayInfo));
check(replayInfo.bg.state === 'playing' && replayInfo.bg.srcHead.startsWith('data:image/gif') && replayInfo.decosPlaying >= 2, '重新开启动效：恢复正常循环播放');
await page.keyboard.press('Escape');

/* ---------------- 3. 页面不可见 → 静态首帧；恢复可见 → 继续播放 ---------------- */
const hiddenInfo = await page.evaluate(async () => {
  const orig = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 300));
  const bg = document.querySelector('.table-bg .custom-bg-img');
  const hiddenRes = { state: bg.getAttribute('data-motion-image'), srcHead: bg.src.slice(0, 24), nw: bg.naturalWidth };
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 300));
  const visibleRes = { state: bg.getAttribute('data-motion-image'), srcHead: bg.src.slice(0, 22), nw: bg.naturalWidth };
  return { hiddenRes, visibleRes };
});
console.log('VISIBILITY:', JSON.stringify(hiddenInfo));
check(hiddenInfo.hiddenRes.state === 'still' && hiddenInfo.hiddenRes.srcHead.startsWith('data:image/webp') && hiddenInfo.hiddenRes.nw > 0, '页面不可见：暂停动态并显示静态首帧（不空白）');
check(hiddenInfo.visibleRes.state === 'playing' && hiddenInfo.visibleRes.srcHead.startsWith('data:image/gif'), '页面恢复可见：恢复循环播放');

/* ---------------- 4. 多帧 GIF 循环 + 动态 WebP 桌布 ---------------- */
if (fs.existsSync(webpLoopPath)) {
  await page.locator('[data-testid="nav-editor"]').click();
  await page.waitForSelector('[data-testid="editor-screen"]');
  await page.locator('.tray-tab', { hasText: '桌布' }).click();
  await page.locator('[data-testid="bg-file-input"]').setInputFiles(webpLoopPath);
  await page.waitForFunction(() => document.querySelector('.editor-scene .custom-bg-img')?.src.startsWith('data:image/webp'), null, { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.editor-scene .custom-bg-img')?.getAttribute('data-motion-image') === 'playing', null, { timeout: 8000 });
  // 保存退出后到 localStorage 检查动态 WebP 已被改成无限循环
  await page.locator('[data-testid="editor-save-exit"]').click();
  await page.waitForSelector('[data-testid="table-screen"]');
  await page.waitForTimeout(500);
  const webpStored = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('fateloom.layouts.v1') || '{}');
    const scheme = raw.schemes?.find((s) => s.id === raw.activeSchemeId) || raw.schemes?.[0];
    const src = scheme?.background?.src || '';
    const b64 = src.split(',')[1] || '';
    const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return { mime: src.slice(0, 24), bytes: Array.from(bytes) };
  });
  const webpStoredBuf = Buffer.from(webpStored.bytes);
  console.log('stored webp mime=', webpStored.mime, 'loopCount(patched)=', webpLoopCount(webpStoredBuf));
  check(webpStored.mime.startsWith('data:image/webp') && webpLoopCount(webpStoredBuf) === 0, '动态 WebP 导入：保留动画并被改成无限循环');
  // 关动效 → 静态首帧；重开 → 播放
  await page.locator('[data-testid="nav-settings"]').click();
  await page.waitForSelector('[data-testid="motion-switch"]');
  await page.locator('[data-testid="motion-switch"]').click();
  await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-motion') === 'off');
  await page.waitForFunction(() => document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'still', null, { timeout: 8000 });
  const webpStill = await page.evaluate(() => { const i = document.querySelector('.table-bg .custom-bg-img'); return { state: i.getAttribute('data-motion-image'), nw: i.naturalWidth, nh: i.naturalHeight, srcHead: i.src.slice(0, 24), complete: i.complete }; });
  console.log('WEBP still:', JSON.stringify(webpStill));
  check(webpStill.state === 'still' && webpStill.nw > 0 && webpStill.complete, '动态 WebP 关闭动效后显示静态首帧且不空白');
  await page.locator('[data-testid="motion-switch"]').click();
  await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-motion') === 'on');
  await page.waitForFunction(() => document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'playing', null, { timeout: 8000 });
  const webpPlay = await page.evaluate(() => { const i = document.querySelector('.table-bg .custom-bg-img'); return { state: i.getAttribute('data-motion-image'), srcHead: i.src.slice(0, 24), nw: i.naturalWidth }; });
  console.log('WEBP play:', JSON.stringify(webpPlay));
  check(webpPlay.state === 'playing' && webpPlay.srcHead.startsWith('data:image/webp') && webpPlay.nw > 0, '动态 WebP 重新开启动效后恢复循环播放');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOT, 'tarot-media-table-webp.png') });
}

/* ---------------- 5. 关闭动效 + 刷新页面：仍是静态首帧，不空白、可恢复 ---------------- */
await page.locator('[data-testid="nav-settings"]').click();
await page.waitForSelector('[data-testid="motion-switch"]');
if ((await page.locator('[data-testid="motion-switch"]').getAttribute('aria-checked')) === 'true') {
  await page.locator('[data-testid="motion-switch"]').click();
  await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-motion') === 'off');
}
await page.keyboard.press('Escape');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('[data-testid="cover-start"]');
await page.locator('[data-testid="cover-start"]').click();
await page.waitForSelector('[data-testid="table-screen"]');
await page.waitForFunction(() => document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'still', null, { timeout: 10000 });
const reloadStill = await page.evaluate(() => { const i = document.querySelector('.table-bg .custom-bg-img'); return { state: i.getAttribute('data-motion-image'), nw: i.naturalWidth, nh: i.naturalHeight, complete: i.complete, srcHead: i.src.slice(0, 24) }; });
console.log('RELOAD (motion off):', JSON.stringify(reloadStill));
check(reloadStill.state === 'still' && reloadStill.nw > 0 && reloadStill.complete, '刷新后（动效关闭）动态素材仍显示静态首帧，不空白');
await page.locator('[data-testid="nav-settings"]').click();
await page.waitForSelector('[data-testid="motion-switch"]');
await page.locator('[data-testid="motion-switch"]').click();
await page.waitForFunction(() => document.querySelector('.app')?.getAttribute('data-motion') === 'on');
await page.waitForFunction(() => document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'playing', null, { timeout: 8000 });
check(true, '刷新后重新开启动效：恢复循环播放');
await page.keyboard.press('Escape');

/* ---------------- 6. 旧存档里“只播一次”的 GIF：运行时也会改成无限循环 ---------------- */
await page.evaluate((b64) => {
  const raw = JSON.parse(localStorage.getItem('fateloom.layouts.v1') || '{}');
  const scheme = raw.schemes?.find((s) => s.id === raw.activeSchemeId) || raw.schemes?.[0];
  if (scheme) scheme.background = { kind: 'custom', id: 'bg-legacy', src: `data:image/gif;base64,${b64}`, name: 'legacy.gif' };
  localStorage.setItem('fateloom.layouts.v1', JSON.stringify(raw));
  localStorage.setItem('fateloom.settings.v1', JSON.stringify({ motion: true, sound: false, music: false }));
}, gifBuf.toString('base64'));
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('[data-testid="cover-start"]');
await page.locator('[data-testid="cover-start"]').click();
await page.waitForSelector('[data-testid="table-screen"]');
await page.waitForFunction(() => document.querySelector('.table-bg .custom-bg-img')?.getAttribute('data-motion-image') === 'playing', null, { timeout: 10000 });
const legacyInfo = await page.evaluate(() => {
  const img = document.querySelector('.table-bg .custom-bg-img');
  const b64 = img.src.split(',')[1] || '';
  const bin = atob(b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const raw = JSON.parse(localStorage.getItem('fateloom.layouts.v1') || '{}');
  const scheme = raw.schemes?.find((s) => s.id === raw.activeSchemeId) || raw.schemes?.[0];
  return { state: img.getAttribute('data-motion-image'), bytes: Array.from(bytes), storedSrcHead: (scheme?.background?.src || '').slice(0, 30), storedLen: (scheme?.background?.src || '').length, imgLen: img.src.length };
});
const legacyBuf = Buffer.from(legacyInfo.bytes);
console.log('LEGACY runtime patch: state=', legacyInfo.state, 'play loopCount=', gifLoopCount(legacyBuf), 'imgLen=', legacyInfo.imgLen, 'storedLen=', legacyInfo.storedLen);
check(legacyInfo.state === 'playing' && gifLoopCount(legacyBuf) === 0, '旧存档的“只播一次”GIF 在运行时也被改成无限循环播放');
await page.screenshot({ path: path.join(SHOT, 'tarot-media-legacy.png') });

check(pageErrors.length === 0, `动态图片测试全程无页面错误 (${pageErrors.join(' | ')})`);
await browser.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\nmedia-smoke: ${passed} 通过 / ${failed} 失败`);
if (failures.length > 0) console.log('失败项：\n' + failures.map((f, i) => `${i + 1}. ${f}`).join('\n'));
process.exitCode = failed > 0 || pageErrors.length > 0 ? 1 : 0;
