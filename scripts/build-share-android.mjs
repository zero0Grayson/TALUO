// 分享版 Android APK 隔离构建脚本：
// 1. 先运行 scripts/build-share.mjs 生成干净的 dist-share/（绝不碰 dist/ 或个人配置）。
// 2. 在临时隔离目录组装 Android 工程：只拷贝 整理/src/main（跳过旧 assets/www/），注入最新 dist-share/。
// 3. 使用独立包名 com.zero.fateloom.share 编译签名，输出到 release-share/android/zero-fateloom-share-0.5.0.apk。
// 4. 自动调用 verify-share-build.mjs 解压扫描最终 APK。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_SHARE = path.join(ROOT, 'dist-share');
const SRC_MAIN = path.join(ROOT, '整理', 'src', 'main');
const OUT_DIR = path.join(ROOT, 'release-share', 'android');
const OUT_APK = path.join(OUT_DIR, 'zero-fateloom-share-0.5.0.apk');
const SHARE_APP_ID = 'com.zero.fateloom.share';

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
  if (res.status !== 0) {
    throw new Error(`命令执行失败：${cmd} ${args.join(' ')} (exit ${res.status})`);
  }
}

function findLatestDir(parent) {
  if (!fs.existsSync(parent)) return null;
  const dirs = fs
    .readdirSync(parent, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  return dirs.length > 0 ? path.join(parent, dirs[0]) : null;
}

// Step 1: Build clean dist-share (never touches dist/)
if (!process.argv.includes('--skip-web')) {
  run(process.execPath, [path.join(ROOT, 'scripts', 'build-share.mjs')]);
}
if (!fs.existsSync(path.join(DIST_SHARE, 'index.html'))) {
  throw new Error('缺少 dist-share/index.html，请先运行 npm run build:share。');
}
if (!fs.existsSync(SRC_MAIN)) {
  throw new Error(`缺少 Android 源码目录：${SRC_MAIN}`);
}

// 同步干净的 dist-share 到 整理/src/main/assets/www，保证 Gradle / 预览模拟器始终使用最新前端产物
const embeddedWww = path.join(SRC_MAIN, 'assets', 'www');
fs.rmSync(embeddedWww, { recursive: true, force: true });
fs.cpSync(DIST_SHARE, embeddedWww, { recursive: true });

const sdk = process.env.ANDROID_SDK_ROOT || process.env.ANDROID_HOME;
if (!sdk) throw new Error('未设置 ANDROID_SDK_ROOT 或 ANDROID_HOME。');
const buildTools = findLatestDir(path.join(sdk, 'build-tools'));
const platformDir = findLatestDir(path.join(sdk, 'platforms'));
if (!buildTools || !platformDir) {
  throw new Error('未找到 Android build-tools 或 platforms。');
}
const androidJar = path.join(platformDir, 'android.jar');
const aapt2 = path.join(buildTools, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
const d8 = path.join(buildTools, process.platform === 'win32' ? 'd8.bat' : 'd8');
const zipalign = path.join(buildTools, process.platform === 'win32' ? 'zipalign.exe' : 'zipalign');
const apksigner = path.join(buildTools, process.platform === 'win32' ? 'apksigner.bat' : 'apksigner');
const keystore = process.env.KEYSTORE_PATH || path.join(ROOT, 'debug.keystore');
const storePass = process.env.STORE_PASSWORD || 'android';
const keyAlias = process.env.KEY_ALIAS || 'androiddebugkey';
const keyPass = process.env.KEY_PASSWORD || 'android';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fateloom-android-share-'));
try {
  const resDir = path.join(SRC_MAIN, 'res');
  const manifestIn = path.join(SRC_MAIN, 'AndroidManifest.xml');
  const javaIn = path.join(SRC_MAIN, 'java', 'com', 'zero', 'fateloom', 'MainActivity.java');
  const stagedAssets = path.join(work, 'assets');
  const stagedWww = path.join(stagedAssets, 'www');
  const compiledRes = path.join(work, 'compiled_res.zip');
  const genDir = path.join(work, 'gen');
  const classesDir = path.join(work, 'classes');
  const dexDir = path.join(work, 'dex');
  const unsignedApk = path.join(work, 'unsigned.apk');
  const withDexApk = path.join(work, 'with-dex.apk');
  const alignedApk = path.join(work, 'aligned.apk');
  fs.mkdirSync(stagedWww, { recursive: true });
  fs.mkdirSync(genDir, { recursive: true });
  fs.mkdirSync(classesDir, { recursive: true });
  fs.mkdirSync(dexDir, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 只拷贝干净的 dist-share，不读取 整理/src/main/assets/www 中的旧开发版产物
  fs.cpSync(DIST_SHARE, stagedWww, { recursive: true });

  // 在临时副本中补充 package 属性（不修改原 AndroidManifest.xml，兼容 AGP/Gradle）
  const rawManifest = fs.readFileSync(manifestIn, 'utf8');
  const stagedManifest = path.join(work, 'AndroidManifest.xml');
  const patchedManifest = /\bpackage=/.test(rawManifest)
    ? rawManifest.replace(/\bpackage="[^"]*"/, `package="${SHARE_APP_ID}"`)
    : rawManifest.replace(/<manifest\b/, `<manifest package="${SHARE_APP_ID}"`);
  fs.writeFileSync(stagedManifest, patchedManifest, 'utf8');

  // aapt2 compile & link with isolated share package ID
  run(aapt2, ['compile', '--dir', resDir, '-o', compiledRes]);
  run(aapt2, [
    'link',
    '-o', unsignedApk,
    '-I', androidJar,
    '--manifest', stagedManifest,
    '--java', genDir,
    '--min-sdk-version', '24',
    '--target-sdk-version', '36',
    '--version-code', '5',
    '--version-name', '0.5.0-share',
    '-A', stagedAssets,
    compiledRes,
    '--auto-add-overlay',
  ]);

  // javac (include generated R.java from isolated package)
  const rJava = [];
  const walkJava = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walkJava(p);
      else if (p.endsWith('.java')) rJava.push(p);
    }
  };
  walkJava(genDir);
  run('javac', ['-source', '11', '-target', '11', '-encoding', 'UTF-8', '-cp', androidJar, '-d', classesDir, javaIn, ...rJava]);

  // Collect class files and dex them
  const classFiles = [];
  const walkClass = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walkClass(p);
      else if (p.endsWith('.class')) classFiles.push(p);
    }
  };
  walkClass(classesDir);
  run(d8, ['--min-api', '24', '--lib', androidJar, '--output', dexDir, ...classFiles]);

  // Add classes.dex into APK
  fs.copyFileSync(unsignedApk, withDexApk);
  run('zip', ['-q', '-j', withDexApk, path.join(dexDir, 'classes.dex')]);

  // Align & sign
  run(zipalign, ['-f', '4', withDexApk, alignedApk]);
  run(apksigner, [
    'sign',
    '--ks', keystore,
    '--ks-pass', `pass:${storePass}`,
    '--ks-key-alias', keyAlias,
    '--key-pass', `pass:${keyPass}`,
    '--out', OUT_APK,
    alignedApk,
  ]);
  run(apksigner, ['verify', OUT_APK]);

  // Final security scan inside the built APK
  run(process.execPath, [path.join(ROOT, 'scripts', 'verify-share-build.mjs'), OUT_APK]);
  console.log(`\n分享版 APK 已生成并通过安全自检：${OUT_APK}`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
