// 分享版安全自检：扫描构建产物（包括自动解压扫描 .apk/.zip/.aab/.jar 内部文件），
// 确认不包含开发者的接口地址、模型或任何密钥形态的字符串。
// 用法：node scripts/verify-share-build.mjs <目录或文件> [更多路径...]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FORBIDDEN = [
  { name: '开发者接口地址 IP', re: /62\.84\.174\.118/ },
  { name: '开发者接口端口', re: /41729/ },
  { name: '开发者模型名', re: /deepseek-v4\.1-flash-free|opencode-zen-free/ },
  { name: 'sk- 形态密钥', re: /\bsk-[A-Za-z0-9_-]{16,}/ },
  { name: 'Bearer 密钥形态', re: /Bearer\s+[A-Za-z0-9._-]{20,}/ },
  { name: '开发版存储命名空间（不应写死在分享版数据里）', re: /fateloom\.aiKey\.dev\.v1/ },
];

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error('用法：node scripts/verify-share-build.mjs <目录或文件> [更多路径...]');
  process.exit(2);
}

const ARCHIVE_EXT = /\.(apk|aab|zip|jar)$/i;
const TEXT_EXT = /\.(js|mjs|cjs|css|html|json|txt|xml|java|kt|properties|svg|map)$/i;

function walk(p, out) {
  const stat = fs.statSync(p);
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(p)) walk(path.join(p, name), out);
  } else {
    out.push(p);
  }
  return out;
}

const tempDirs = [];
let hits = 0;
let scanned = 0;

function scanFile(file, label) {
  const buf = fs.readFileSync(file);
  const isText = TEXT_EXT.test(file);
  const text = isText ? buf.toString('utf8') : buf.toString('latin1');
  scanned += 1;
  for (const rule of FORBIDDEN) {
    if (rule.re.test(text)) {
      hits += 1;
      console.log(`✗ ${rule.name} → ${label}`);
    }
  }
}

function scanPath(targetPath, displayPrefix) {
  const files = walk(targetPath, []);
  for (const file of files) {
    const label = displayPrefix
      ? `${displayPrefix}!${path.relative(targetPath, file)}`
      : path.relative(process.cwd(), file);
    if (ARCHIVE_EXT.test(file)) {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fateloom-scan-'));
      tempDirs.push(tmp);
      const res = spawnSync('unzip', ['-q', '-o', file, '-d', tmp], { stdio: 'ignore' });
      if (res.status === 0) {
        scanPath(tmp, label);
      } else {
        // 如果没有 unzip 或非标准包，仍做原始字节扫描兜底
        scanFile(file, label);
      }
      continue;
    }
    scanFile(file, label);
  }
}

try {
  for (const t of targets) {
    const abs = path.resolve(t);
    if (!fs.existsSync(abs)) {
      console.error(`警告：路径不存在 → ${t}`);
      hits += 1;
      continue;
    }
    scanPath(abs, '');
  }
} finally {
  for (const d of tempDirs) {
    fs.rmSync(d, { recursive: true, force: true });
  }
}

if (hits > 0) {
  console.log(`\n未通过：发现 ${hits} 处个人配置痕迹或缺失目标，分享版不得发布。`);
  process.exit(1);
}
console.log(`通过：已扫描 ${scanned} 个文件（含压缩包内部内容），未发现开发者个人接口地址、模型或密钥。`);
