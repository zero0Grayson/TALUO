// 提示词编辑 + API 密钥迁移 的界面自检（不联网、不消耗 API 额度，接口全部用 page.route 模拟）。
// 每次使用独立的临时浏览器资料目录，绝不读写开发者的真实浏览器数据。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const URL = process.env.APP_URL || 'http://127.0.0.1:5173';
const OUT = path.join(ROOT, 'preview');
const TMP = path.join(os.tmpdir(), `fateloom-prompt-${Date.now()}`);
fs.mkdirSync(OUT, { recursive: true });

let passed = 0;
let failed = 0;
const check = (cond, msg) => {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${msg}`);
  }
};

const browser = await chromium.launch({ executablePath: EDGE, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const boot = async () => {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
};

try {
  console.log('== 1. 默认提示词与设置入口');
  await page.addInitScript(() => {
    localStorage.setItem('fateloom.settings.v1', JSON.stringify({ motion: false, music: false, sound: false }));
  });
  await boot();
  await page.locator('[data-testid="cover-settings"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  check(await page.locator('[data-testid="open-prompt-editor"]').count() === 1, '设置页出现「解读提示词 → 编辑提示词」入口');
  await page.locator('[data-testid="open-prompt-editor"]').click();
  await page.waitForSelector('[data-testid="prompt-modal"]');
  const defaultText = await page.locator('[data-testid="prompt-textarea"]').inputValue();
  check(defaultText.includes('ZERO · THE LOOM OF FATE') && defaultText.includes('始终围绕用户真正想知道的事情作答。'), '首次打开显示完整内置默认提示词');
  check(defaultText.length > 2000, `默认提示词长度正常（${defaultText.length} 字符）`);
  check((await page.locator('[data-testid="prompt-count"]').innerText()).includes('当前'), '显示当前字数');
  check((await page.locator('[data-testid="prompt-save"]').isDisabled()), '未修改时保存按钮不可点');

  console.log('== 2. 编辑、保存、取消');
  const area = page.locator('[data-testid="prompt-textarea"]');
  await area.fill(`${defaultText}\n\n【测试修改】只用于自检。`);
  check(await page.locator('[data-testid="prompt-save"]').isEnabled(), '修改后保存按钮可用');
  await page.locator('[data-testid="prompt-cancel"]').click();
  check((await area.inputValue()) === defaultText, '取消修改后恢复为已保存内容');
  await area.fill(`${defaultText}\n\n【测试修改】只用于自检。`);
  await page.locator('[data-testid="prompt-save"]').click();
  await page.waitForSelector('[data-testid="prompt-message"]');
  check(
    (await page.evaluate(() => JSON.parse(localStorage.getItem('fateloom.aiPrompt.v1') || 'null')?.text || '')).includes('【测试修改】'),
    '保存后写入本地持久化（fateloom.aiPrompt.v1）',
  );
  check(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('62.84.174.118'), '本地存储不含开发者接口地址（默认已清空）');

  console.log('== 3. 刷新 / 重新打开');
  await boot();
  await page.locator('[data-testid="cover-settings"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('[data-testid="open-prompt-editor"]').click();
  await page.waitForSelector('[data-testid="prompt-modal"]');
  check((await page.locator('[data-testid="prompt-textarea"]').inputValue()).includes('【测试修改】'), '关闭重开后仍保留自定义提示词');
  await shotSafe('prompt-editor.png');

  console.log('== 4. 导出不含接口地址与密钥');
  await page.evaluate(() => {
    window.__exported = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      blob.text().then((t) => {
        window.__exported = t;
      });
      return orig(blob);
    };
  });
  await page.locator('[data-testid="prompt-export"]').click();
  await page.waitForFunction(() => typeof window.__exported === 'string', null, { timeout: 5000 }).catch(() => undefined);
  const exportedBytes = await page.evaluate(() => window.__exported);
  check(typeof exportedBytes === 'string' && exportedBytes.includes('【测试修改】'), '导出的 TXT 包含提示词正文');
  check(typeof exportedBytes === 'string' && !/62\.84|base_?url|apikey|api_key|sk-|Bearer/i.test(exportedBytes), '导出的 TXT 不含接口地址、密钥或设置字段');

  console.log('== 5. 恢复默认需要二次确认');
  await page.locator('[data-testid="prompt-reset"]').click();
  check(await page.locator('[data-testid="prompt-reset-confirm"]').count() === 1, '点击「恢复默认」先出现二次确认');
  await page.locator('[data-testid="prompt-reset-no"]').click();
  check((await page.locator('[data-testid="prompt-textarea"]').inputValue()).includes('【测试修改】'), '点「再想想」不会恢复');
  await page.locator('[data-testid="prompt-reset"]').click();
  await page.locator('[data-testid="prompt-reset-yes"]').click();
  await page.waitForTimeout(150);
  check((await page.locator('[data-testid="prompt-textarea"]').inputValue()).startsWith('ZERO · THE LOOM OF FATE'), '确认后恢复为内置默认版本');
  check(!(await page.evaluate(() => localStorage.getItem('fateloom.aiPrompt.v1'))), '恢复默认后删除自定义存储');

  console.log('== 6. 导入 TXT');
  const importFile = path.join(os.tmpdir(), `prompt-import-${Date.now()}.txt`);
  fs.writeFileSync(importFile, '\uFEFF导入测试：请用简短的语言解读。\r\n第二行。', 'utf8');
  await page.locator('[data-testid="prompt-file"]').setInputFiles(importFile);
  await page.waitForFunction(() => document.querySelector('[data-testid="prompt-textarea"]')?.value.includes('导入测试'));
  check((await page.locator('[data-testid="prompt-textarea"]').inputValue()).startsWith('导入测试'), '导入 TXT 去掉 BOM 并替换编辑框内容');
  await page.locator('[data-testid="prompt-cancel"]').click();

  console.log('== 7. 旧 sessionStorage 密钥迁移（模拟浏览器版）');
  await page.evaluate(() => sessionStorage.setItem('fateloom.aiKey.v1', 'sk-migrate-check-0000000000'));
  await boot();
  const migrated = await page.evaluate(() => ({
    legacyLeft: sessionStorage.getItem('fateloom.aiKey.v1'),
    newValue: localStorage.getItem('fateloom.aiKey.dev.v1'),
  }));
  check(migrated.newValue === 'sk-migrate-check-0000000000', '旧密钥迁移写入新的安全存储');
  check(migrated.legacyLeft === null, '迁移校验成功后才删除旧存储');

  await page.locator('[data-testid="cover-settings"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  check((await page.locator('[data-testid="api-state"]').innerText()).includes('已填写密钥'), '迁移后设置页显示已保存密钥');
  check((await page.locator('[data-testid="api-key"]').inputValue()) === '', '设置页不回显密钥内容');
  check((await page.locator('[data-testid="secret-notice"]').innerText()).includes('迁移'), '设置页提示已完成迁移');

  console.log('== 8. 重新打开不会清空密钥（配置不被重置）');
  await boot();
  await page.locator('[data-testid="cover-settings"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  check((await page.locator('[data-testid="api-state"]').innerText()).includes('已填写密钥'), '再次打开软件仍然保留密钥');

  console.log('== 9. 真实 AI 请求读取当前提示词（拦截请求体，不联网）');
  await page.locator('[data-testid="settings-close"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await page.locator('[data-testid="cover-settings"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('[data-testid="api-base-url"]').fill('http://127.0.0.1:9/v1');
  await page.locator('[data-testid="api-model"]').fill('mock-model');
  await page.locator('[data-testid="api-stream"]').uncheck();
  await page.locator('[data-testid="api-save"]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="api-message"]')?.textContent?.includes('已保存'));
  await page.locator('[data-testid="settings-close"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });

  await page.evaluate(() => {
    localStorage.setItem('fateloom.aiPrompt.v1', JSON.stringify({ text: '【自检】这是当前生效的自定义风格。' }));
  });
  let body = null;
  await page.route('**/chat/completions', async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ choices: [{ message: { content: '模拟回复' }, finish_reason: 'stop' }] }),
    });
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  await page.locator('[data-testid="cover-settings"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]');
  await page.locator('[data-testid="settings-close"]').click();
  await page.waitForSelector('[data-testid="settings-modal"]', { state: 'detached' });
  await page.locator('[data-testid="cover-start"]').click();
  await page.waitForSelector('[data-testid="table-screen"]');
  await page.waitForTimeout(250);
  await page.locator('[data-testid="open-ai-btn"]').click();
  await page.waitForSelector('.tray--open');
  await page.locator('[data-testid="chat-input"]').fill('请解读这次占卜。');
  await page.locator('[data-testid="chat-send"]').click();
  await page.waitForTimeout(1200);

  const system = body?.messages?.find((m) => m.role === 'system')?.content ?? '';
  check(body !== null, '真实 AI 请求已发出（已被拦截，未联网）');
  check(system.startsWith('【自检】这是当前生效的自定义风格。'), '请求的 system 消息以当前保存的自定义提示词开头');
  check(!system.includes('你是「zero · 命运织机」的 AI 解读助手'), '请求中不再含旧的硬编码开头');
  check(system.includes('【技术约束（由软件提供，不可省略）】') && system.includes('【本次占卜】'), '牌阵数据与技术约束仍由代码追加');
  check(body?.stream === false && body?.model === 'mock-model', '请求体携带设置页保存的模型与流式开关');
  check(errors.length === 0, `页面没有脚本错误（${errors.join(' | ') || '无'}）`);
  console.log(`\n结果：${passed} 通过，${failed} 失败`);
} catch (error) {
  failed += 1;
  console.error('脚本异常：', error);
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(failed > 0 ? 1 : 0);
}

async function shotSafe(name) {
  await page.screenshot({ path: path.join(OUT, name), timeout: 30000 }).catch(() => undefined);
}
