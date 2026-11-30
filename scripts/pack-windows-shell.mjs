// 把 resources/ 打成一个"tar + zlib deflate"的载荷，供 Windows 壳嵌进 exe 的 RCDATA。
// 格式：前 8 字节小端 uint64 = tar 未压缩长度，随后是 zlib(deflate) 流。
// 运行时用 miniz 的 mz_uncompress 一次性解出来，再按 tar 头解析成按路径索引的内存表。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'resources');
const OUT = path.join(ROOT, 'windows-shell', 'payload.bin');

if (!fs.existsSync(path.join(SRC, 'index.html'))) {
  console.error('[pack-windows-shell] resources/index.html 不存在，先跑 pack-neutralino.mjs');
  process.exit(1);
}

function pad512(buffer) {
  const rest = buffer.length % 512;
  return rest === 0 ? buffer : Buffer.concat([buffer, Buffer.alloc(512 - rest)]);
}

function octal(value, width) {
  return value.toString(8).padStart(width - 1, '0') + '\0';
}

function header(name, size, mtime) {
  const buf = Buffer.alloc(512);
  buf.write(name.slice(0, 99), 0, 100, 'utf8');
  buf.write(octal(0o644, 8), 100, 8, 'ascii');
  buf.write(octal(0, 8), 108, 8, 'ascii');
  buf.write(octal(0, 8), 116, 8, 'ascii');
  buf.write(octal(size, 12), 124, 12, 'ascii');
  buf.write(octal(mtime, 12), 136, 12, 'ascii');
  buf.write('        ', 148, 8, 'ascii'); // 校验和占位
  buf.write('0', 156, 1, 'ascii');
  buf.write('ustar\0', 257, 6, 'ascii');
  buf.write('00', 263, 2, 'ascii');

  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += buf[i];
  buf.write(octal(sum, 7) + ' ', 148, 8, 'ascii');
  return buf;
}

function walk(dir, prefix, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, rel, out);
    } else if (entry.isFile()) {
      out.push({ name: rel, data: fs.readFileSync(full) });
    }
  }
}

const entries = [];
walk(SRC, '', entries);

const mtime = Math.floor(new Date('2026-11-30T00:00:00Z').getTime() / 1000);
const parts = [];
for (const entry of entries) {
  parts.push(header(entry.name, entry.data.length, mtime));
  parts.push(pad512(entry.data));
}
parts.push(Buffer.alloc(1024)); // 结束块：两个 512 全零

const tar = Buffer.concat(parts);
const deflated = zlib.deflateSync(tar, { level: 9 });
const headerBuf = Buffer.alloc(8);
headerBuf.writeBigUInt64LE(BigInt(tar.length));

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.concat([headerBuf, deflated]));

console.log(
  `[pack-windows-shell] ${entries.length} 个文件，tar ${(tar.length / 1048576).toFixed(2)}MB → payload ${(fs.statSync(OUT).size / 1048576).toFixed(2)}MB`
);
