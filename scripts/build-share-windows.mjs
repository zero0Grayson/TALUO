// 分享版 Windows EXE 隔离构建脚本（在安装了 Rust / Tauri 的 Windows 电脑上运行）。
// 使用独立配置 src-tauri/tauri.share.conf.json 与干净的 dist-share/，
// 绝不会修改 dist/、release/ 或开发者本机配置。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHARE_CONF = path.join(ROOT, 'src-tauri', 'tauri.share.conf.json');
const DIST_SHARE = path.join(ROOT, 'dist-share');
const OUT_DIR = path.join(ROOT, 'release-share', 'windows');

const env = { ...process.env, VITE_FATELOOM_FLAVOR: 'share' };
for (const key of Object.keys(env)) {
  if (/API_KEY|APIKEY|FATELOOM_(BASE|MODEL|KEY|SECRET|TOKEN)|OPENAI|DEEPSEEK|GEMINI|ANTHROPIC|OPENROUTER|SILICONFLOW|ZHIPU|MOONSHOT|QWEN|^VITE_API/i.test(key)) {
    delete env[key];
  }
}

function run(cmd, args) {
  const res = spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.status !== 0) {
    console.error('\n打包失败！你的开发版 dist/、release/ 和本机配置没有受到任何影响。');
    process.exit(res.status ?? 1);
  }
}

function canRun(cmd, args) {
  const res = spawnSync(cmd, args, { cwd: ROOT, env, stdio: 'ignore', shell: process.platform === 'win32' });
  return res.status === 0;
}

if (!fs.existsSync(SHARE_CONF)) {
  console.error(`缺少分享版 Tauri 配置：${SHARE_CONF}`);
  process.exit(1);
}

console.log('=== 第 1 步：生成干净的分享版前端（dist-share）===');
run(process.execPath, [path.join(ROOT, 'scripts', 'build-share.mjs')]);

console.log('\n=== 第 2 步：查找本机 Tauri 打包工具 ===');
let tauriCmd = null;
let tauriArgs = [];
if (canRun('cargo', ['tauri', '--version'])) {
  tauriCmd = 'cargo';
  tauriArgs = ['tauri', 'build', '--config', SHARE_CONF];
  console.log('已找到：cargo tauri');
} else if (canRun('tauri', ['--version'])) {
  tauriCmd = 'tauri';
  tauriArgs = ['build', '--config', SHARE_CONF];
  console.log('已找到：tauri CLI');
} else {
  tauriCmd = 'npx';
  tauriArgs = ['--yes', '@tauri-apps/cli@2', 'build', '--config', SHARE_CONF];
  console.log('未检测到本地 tauri，将使用 npx @tauri-apps/cli@2');
}

console.log('\n=== 第 3 步：开始编译分享版 EXE（首次可能需几分钟）===');
run(tauriCmd, tauriArgs);

console.log('\n=== 第 4 步：收集产物并执行安全自检 ===');
fs.mkdirSync(OUT_DIR, { recursive: true });
const copied = [];

const rawExe = path.join(ROOT, 'src-tauri', 'target', 'release', 'zero-fateloom.exe');
if (fs.existsSync(rawExe)) {
  const dst = path.join(OUT_DIR, 'zero-fateloom-share.exe');
  fs.copyFileSync(rawExe, dst);
  copied.push(dst);
}

const nsisDir = path.join(ROOT, 'src-tauri', 'target', 'release', 'bundle', 'nsis');
if (fs.existsSync(nsisDir)) {
  for (const name of fs.readdirSync(nsisDir)) {
    if (name.toLowerCase().endsWith('.exe')) {
      const src = path.join(nsisDir, name);
      const dst = path.join(OUT_DIR, name);
      fs.copyFileSync(src, dst);
      copied.push(dst);
    }
  }
}

if (copied.length === 0) {
  console.error('没有找到生成的 EXE 文件，请检查 src-tauri\\target\\release 目录。');
  process.exit(1);
}

run(process.execPath, [path.join(ROOT, 'scripts', 'verify-share-build.mjs'), DIST_SHARE, ...copied]);

console.log('\n========================================');
console.log('成功！分享版 EXE 已经生成在：');
for (const file of copied) {
  console.log(`  → ${file}`);
}
console.log('========================================\n');
