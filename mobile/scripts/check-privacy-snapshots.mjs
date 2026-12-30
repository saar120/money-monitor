#!/usr/bin/env node
// Verifies that iOS SplashBoard snapshot images (.ktx or .png) contain only the opaque
// splash-logo cover (pure white or pure black outside the centered logo region) and no
// leaked financial UI, sheets, modals, or tab bars.
//
// Usage:
//   node mobile/scripts/check-privacy-snapshots.mjs <file1.ktx|png> [file2 ...]
//   node mobile/scripts/check-privacy-snapshots.mjs --udid <simulator-udid> [--bundle-id <id>]

import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import process from 'node:process';
import { inflateSync } from 'node:zlib';

function decodePng(buffer) {
  const signature = '89504e470d0a1a0a';
  if (buffer.subarray(0, 8).toString('hex') !== signature) {
    throw new Error('Not a PNG file');
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowIn = y * (stride + 1) + 1;
    const rowOut = y * stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[rowIn + x];
      const a = x >= bpp ? pixels[rowOut + x - bpp] : 0;
      const b = y > 0 ? pixels[rowOut - stride + x] : 0;
      const c = x >= bpp && y > 0 ? pixels[rowOut - stride + x - bpp] : 0;
      let decoded = value;
      if (filter === 1) decoded = (value + a) & 0xff;
      else if (filter === 2) decoded = (value + b) & 0xff;
      else if (filter === 3) decoded = (value + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) decoded = (value + paeth(a, b, c)) & 0xff;
      pixels[rowOut + x] = decoded;
    }
  }
  return { width, height, bpp, pixels };
}

function analyzeSnapshot(pngPath) {
  const { width, height, bpp, pixels } = decodePng(readFileSync(pngPath));
  // Detect canvas polarity from the four corners.
  const corner = (x, y) => {
    const i = (y * width + x) * bpp;
    return (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
  };
  const avgCorner =
    (corner(4, 4) +
      corner(width - 5, 4) +
      corner(4, height - 5) +
      corner(width - 5, height - 5)) /
    4;
  const isLight = avgCorner >= 128;
  const matchesCanvas = (r, g, b) =>
    isLight ? r >= 248 && g >= 248 && b >= 248 : r <= 8 && g <= 8 && b <= 8;

  // The centered 84pt splash logo sits well inside x in [32%, 68%], y in [38%, 62%].
  const logoLeft = Math.floor(width * 0.32);
  const logoRight = Math.ceil(width * 0.68);
  const logoTop = Math.floor(height * 0.38);
  const logoBottom = Math.ceil(height * 0.62);

  let outerTotal = 0;
  let outerLeaked = 0;
  let centerNonCanvas = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * bpp;
      const inCenter = x >= logoLeft && x <= logoRight && y >= logoTop && y <= logoBottom;
      const ok = matchesCanvas(pixels[i], pixels[i + 1], pixels[i + 2]);
      if (inCenter) {
        if (!ok) centerNonCanvas++;
      } else {
        outerTotal++;
        if (!ok) outerLeaked++;
      }
    }
  }

  const leakPercent = (outerLeaked / Math.max(1, outerTotal)) * 100;
  const hasLogo = centerNonCanvas > 200;
  const ok = leakPercent < 0.1 && hasLogo;
  return {
    mode: isLight ? 'light' : 'dark',
    width,
    height,
    leakPercent,
    hasLogo,
    ok,
  };
}

function collectSimulatorSnapshots(udid, bundleId) {
  const container = execFileSync(
    'xcrun',
    ['simctl', 'get_app_container', udid, bundleId, 'data'],
    { encoding: 'utf8' },
  ).trim();
  const base = join(container, 'Library', 'SplashBoard', 'Snapshots');
  const files = [];
  for (const entry of readdirSync(base)) {
    if (!entry.startsWith('sceneID:')) continue;
    const dir = join(base, entry);
    if (!statSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir)) {
      if (file.endsWith('.ktx')) files.push(join(dir, file));
    }
  }
  return files;
}

const args = process.argv.slice(2);
let inputs;
if (args.includes('--udid')) {
  const udid = args[args.indexOf('--udid') + 1];
  const bundleIdx = args.indexOf('--bundle-id');
  const bundleId = bundleIdx >= 0 ? args[bundleIdx + 1] : 'com.saaramrani.moneymonitor.mobile';
  inputs = collectSimulatorSnapshots(udid, bundleId);
  if (inputs.length === 0) {
    console.error(`No sceneID:* .ktx snapshots found for ${bundleId} on ${udid}`);
    process.exit(2);
  }
} else {
  inputs = args;
}

if (inputs.length === 0) {
  console.error(
    'Usage: check-privacy-snapshots.mjs <file.ktx|file.png ...> | --udid <UDID> [--bundle-id <id>]',
  );
  process.exit(2);
}

const scratch = mkdtempSync(join(tmpdir(), 'mm-snap-verify-'));
let failed = false;
try {
  for (let i = 0; i < inputs.length; i++) {
    const file = inputs[i];
    let pngPath = file;
    if (extname(file).toLowerCase() !== '.png') {
      pngPath = join(scratch, `snap-${i}.png`);
      execFileSync('sips', ['-s', 'format', 'png', file, '--out', pngPath], { stdio: 'ignore' });
    }
    const result = analyzeSnapshot(pngPath);
    const status = result.ok ? 'PASS' : 'FAIL';
    console.log(
      `${status} ${basename(file)} (${result.mode} ${result.width}x${result.height}, outerLeak=${result.leakPercent.toFixed(3)}%, hasLogo=${result.hasLogo})`,
    );
    if (!result.ok) failed = true;
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

process.exit(failed ? 1 : 0);
