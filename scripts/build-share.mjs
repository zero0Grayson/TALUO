// 分享版前端构建：只设置版本标识 VITE_FATELOOM_FLAVOR=share，输出到独立目录 dist-share。
// 不读取、不复制、不修改开发者的任何配置或密钥；开发版 dist/ 不会被触碰。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist-share');

const env = { ...process.env, VITE_FATELOOM_FLAVOR: 'share' };
// 不允许外部环境变量把个人密钥或接口地址注入分享版
for (const key of Object.keys(env)) {
  if (/API_KEY|APIKEY|FATELOOM_(BASE|MODEL|KEY|SECRET|TOKEN)|OPENAI|DEEPSEEK|GEMINI|ANTHROPIC|OPENROUTER|SILICONFLOW|ZHIPU|MOONSHOT|QWEN|^VITE_API/i.test(key)) {
    delete env[key];
  }
}

const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
if (!fs.existsSync(viteBin)) {
  console.error('未找到 node_modules/vite，请先运行 npm ci 或 npm install。');
  process.exit(1);
}

// vite.config.ts 会在 VITE_FATELOOM_FLAVOR=share 时把 envDir 指向空目录，避免加载本地 .env*
const result = spawnSync(
  process.execPath,
  [viteBin, 'build', '--outDir', OUT, '--emptyOutDir'],
  {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  },
);
if (result.status !== 0) {
  console.error('分享版构建失败；开发版 dist/ 与本机配置未受影响。');
  process.exit(result.status ?? 1);
}

const verify = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'verify-share-build.mjs'), OUT], {
  cwd: ROOT,
  stdio: 'inherit',
});
if (verify.status !== 0) {
  console.error('分享版安全自检未通过，请不要分发 dist-share。');
  process.exit(verify.status ?? 1);
}

console.log(`分享版前端已生成并通过安全自检：${OUT}`);
