import zlib from 'node:zlib';
import { extractAppInitials, pickAppAccentColor } from './appPwaRuntime.ts';

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// Normalized vector stroke segments [x1, y1, x2, y2] in [0..1] x [0..1] box
const GLYPHS: Record<string, Array<[number, number, number, number]>> = {
  A: [[0.1, 0.95, 0.5, 0.05], [0.5, 0.05, 0.9, 0.95], [0.24, 0.65, 0.76, 0.65]],
  B: [[0.18, 0.05, 0.18, 0.95], [0.18, 0.05, 0.68, 0.05], [0.68, 0.05, 0.82, 0.25], [0.82, 0.25, 0.68, 0.48], [0.18, 0.48, 0.72, 0.48], [0.72, 0.48, 0.86, 0.72], [0.86, 0.72, 0.7, 0.95], [0.18, 0.95, 0.7, 0.95]],
  C: [[0.85, 0.2, 0.62, 0.05], [0.62, 0.05, 0.34, 0.05], [0.34, 0.05, 0.16, 0.28], [0.16, 0.28, 0.16, 0.72], [0.16, 0.72, 0.34, 0.95], [0.34, 0.95, 0.62, 0.95], [0.62, 0.95, 0.85, 0.8]],
  D: [[0.18, 0.05, 0.18, 0.95], [0.18, 0.05, 0.58, 0.05], [0.58, 0.05, 0.84, 0.28], [0.84, 0.28, 0.84, 0.72], [0.84, 0.72, 0.58, 0.95], [0.18, 0.95, 0.58, 0.95]],
  E: [[0.2, 0.05, 0.2, 0.95], [0.2, 0.05, 0.82, 0.05], [0.2, 0.49, 0.72, 0.49], [0.2, 0.95, 0.82, 0.95]],
  F: [[0.2, 0.05, 0.2, 0.95], [0.2, 0.05, 0.82, 0.05], [0.2, 0.5, 0.7, 0.5]],
  G: [[0.84, 0.2, 0.62, 0.05], [0.62, 0.05, 0.34, 0.05], [0.34, 0.05, 0.16, 0.28], [0.16, 0.28, 0.16, 0.72], [0.16, 0.72, 0.34, 0.95], [0.34, 0.95, 0.66, 0.95], [0.66, 0.95, 0.84, 0.74], [0.84, 0.74, 0.84, 0.52], [0.54, 0.52, 0.84, 0.52]],
  H: [[0.18, 0.05, 0.18, 0.95], [0.82, 0.05, 0.82, 0.95], [0.18, 0.5, 0.82, 0.5]],
  I: [[0.28, 0.05, 0.72, 0.05], [0.5, 0.05, 0.5, 0.95], [0.28, 0.95, 0.72, 0.95]],
  J: [[0.35, 0.05, 0.8, 0.05], [0.66, 0.05, 0.66, 0.74], [0.66, 0.74, 0.48, 0.95], [0.48, 0.95, 0.26, 0.92], [0.26, 0.92, 0.16, 0.74]],
  K: [[0.18, 0.05, 0.18, 0.95], [0.82, 0.05, 0.22, 0.53], [0.4, 0.4, 0.84, 0.95]],
  L: [[0.22, 0.05, 0.22, 0.95], [0.22, 0.95, 0.82, 0.95]],
  M: [[0.12, 0.95, 0.12, 0.05], [0.12, 0.05, 0.5, 0.62], [0.5, 0.62, 0.88, 0.05], [0.88, 0.05, 0.88, 0.95]],
  N: [[0.18, 0.95, 0.18, 0.05], [0.18, 0.05, 0.82, 0.95], [0.82, 0.95, 0.82, 0.05]],
  O: [[0.34, 0.05, 0.66, 0.05], [0.66, 0.05, 0.85, 0.28], [0.85, 0.28, 0.85, 0.72], [0.85, 0.72, 0.66, 0.95], [0.66, 0.95, 0.34, 0.95], [0.34, 0.95, 0.15, 0.72], [0.15, 0.72, 0.15, 0.28], [0.15, 0.28, 0.34, 0.05]],
  P: [[0.18, 0.95, 0.18, 0.05], [0.18, 0.05, 0.68, 0.05], [0.68, 0.05, 0.84, 0.24], [0.84, 0.24, 0.84, 0.38], [0.84, 0.38, 0.68, 0.54], [0.68, 0.54, 0.18, 0.54]],
  Q: [[0.34, 0.05, 0.66, 0.05], [0.66, 0.05, 0.85, 0.28], [0.85, 0.28, 0.85, 0.72], [0.85, 0.72, 0.66, 0.95], [0.66, 0.95, 0.34, 0.95], [0.34, 0.95, 0.15, 0.72], [0.15, 0.72, 0.15, 0.28], [0.15, 0.28, 0.34, 0.05], [0.58, 0.7, 0.88, 0.98]],
  R: [[0.18, 0.95, 0.18, 0.05], [0.18, 0.05, 0.66, 0.05], [0.66, 0.05, 0.82, 0.22], [0.82, 0.22, 0.82, 0.36], [0.82, 0.36, 0.66, 0.52], [0.66, 0.52, 0.18, 0.52], [0.52, 0.52, 0.84, 0.95]],
  S: [[0.8, 0.18, 0.62, 0.05], [0.62, 0.05, 0.32, 0.05], [0.32, 0.05, 0.18, 0.22], [0.18, 0.22, 0.24, 0.42], [0.24, 0.42, 0.74, 0.56], [0.74, 0.56, 0.84, 0.76], [0.84, 0.76, 0.68, 0.95], [0.68, 0.95, 0.34, 0.95], [0.34, 0.95, 0.16, 0.82]],
  T: [[0.12, 0.05, 0.88, 0.05], [0.5, 0.05, 0.5, 0.95]],
  U: [[0.18, 0.05, 0.18, 0.72], [0.18, 0.72, 0.36, 0.95], [0.36, 0.95, 0.64, 0.95], [0.64, 0.95, 0.82, 0.72], [0.82, 0.72, 0.82, 0.05]],
  V: [[0.14, 0.05, 0.5, 0.95], [0.5, 0.95, 0.86, 0.05]],
  W: [[0.1, 0.05, 0.28, 0.95], [0.28, 0.95, 0.5, 0.36], [0.5, 0.36, 0.72, 0.95], [0.72, 0.95, 0.9, 0.05]],
  X: [[0.16, 0.05, 0.84, 0.95], [0.84, 0.05, 0.16, 0.95]],
  Y: [[0.16, 0.05, 0.5, 0.52], [0.84, 0.05, 0.5, 0.52], [0.5, 0.52, 0.5, 0.95]],
  Z: [[0.16, 0.05, 0.84, 0.05], [0.84, 0.05, 0.16, 0.95], [0.16, 0.95, 0.84, 0.95]],
  '0': [[0.34, 0.05, 0.66, 0.05], [0.66, 0.05, 0.82, 0.28], [0.82, 0.28, 0.82, 0.72], [0.82, 0.72, 0.66, 0.95], [0.66, 0.95, 0.34, 0.95], [0.34, 0.95, 0.18, 0.72], [0.18, 0.72, 0.18, 0.28], [0.18, 0.28, 0.34, 0.05], [0.24, 0.76, 0.76, 0.24]],
  '1': [[0.3, 0.2, 0.54, 0.05], [0.54, 0.05, 0.54, 0.95], [0.26, 0.95, 0.78, 0.95]],
  '2': [[0.2, 0.22, 0.4, 0.05], [0.4, 0.05, 0.68, 0.05], [0.68, 0.05, 0.82, 0.24], [0.82, 0.24, 0.76, 0.44], [0.76, 0.44, 0.18, 0.95], [0.18, 0.95, 0.84, 0.95]],
  '3': [[0.2, 0.14, 0.4, 0.05], [0.4, 0.05, 0.7, 0.05], [0.7, 0.05, 0.82, 0.24], [0.82, 0.24, 0.68, 0.46], [0.44, 0.48, 0.68, 0.46], [0.68, 0.46, 0.84, 0.7], [0.84, 0.7, 0.68, 0.95], [0.68, 0.95, 0.38, 0.95], [0.38, 0.95, 0.18, 0.84]],
  '4': [[0.68, 0.95, 0.68, 0.05], [0.68, 0.05, 0.14, 0.66], [0.14, 0.66, 0.86, 0.66]],
  '5': [[0.8, 0.05, 0.22, 0.05], [0.22, 0.05, 0.2, 0.46], [0.2, 0.46, 0.62, 0.44], [0.62, 0.44, 0.82, 0.62], [0.82, 0.62, 0.8, 0.8], [0.8, 0.8, 0.62, 0.95], [0.62, 0.95, 0.32, 0.95], [0.32, 0.95, 0.16, 0.82]],
  '6': [[0.76, 0.14, 0.56, 0.05], [0.56, 0.05, 0.34, 0.08], [0.34, 0.08, 0.18, 0.34], [0.18, 0.34, 0.18, 0.74], [0.18, 0.74, 0.36, 0.95], [0.36, 0.95, 0.66, 0.95], [0.66, 0.95, 0.82, 0.72], [0.82, 0.72, 0.68, 0.5], [0.68, 0.5, 0.2, 0.5]],
  '7': [[0.16, 0.05, 0.84, 0.05], [0.84, 0.05, 0.36, 0.95]],
  '8': [[0.36, 0.05, 0.64, 0.05], [0.64, 0.05, 0.8, 0.24], [0.8, 0.24, 0.64, 0.48], [0.64, 0.48, 0.36, 0.48], [0.36, 0.48, 0.2, 0.24], [0.2, 0.24, 0.36, 0.05], [0.36, 0.48, 0.18, 0.72], [0.18, 0.72, 0.36, 0.95], [0.36, 0.95, 0.64, 0.95], [0.64, 0.95, 0.82, 0.72], [0.82, 0.72, 0.64, 0.48]],
  '9': [[0.8, 0.5, 0.32, 0.5], [0.32, 0.5, 0.18, 0.3], [0.18, 0.3, 0.34, 0.05], [0.34, 0.05, 0.64, 0.05], [0.64, 0.05, 0.82, 0.26], [0.82, 0.26, 0.82, 0.66], [0.82, 0.66, 0.64, 0.92], [0.64, 0.92, 0.34, 0.95], [0.34, 0.95, 0.22, 0.84]],
};

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0) {
    t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  }
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function roundedRectSdf(px: number, py: number, cx: number, cy: number, half: number, radius: number): number {
  const qx = Math.abs(px - cx) - (half - radius);
  const qy = Math.abs(py - cy) - (half - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function blendPixel(
  data: Buffer,
  idx: number,
  sr: number,
  sg: number,
  sb: number,
  alpha: number
): void {
  const a = Math.max(0, Math.min(1, alpha));
  const inv = 1 - a;
  data[idx] = Math.round(data[idx] * inv + sr * a);
  data[idx + 1] = Math.round(data[idx + 1] * inv + sg * a);
  data[idx + 2] = Math.round(data[idx + 2] * inv + sb * a);
  data[idx + 3] = 255;
}

/**
 * Pure TypeScript zero-dependency PNG generator for dynamic per-app PWA icons.
 * Produces crisp anti-aliased RGBA PNG buffers for Express and serverless routes.
 */
export function generateAppIconPng(
  appName: string,
  size: number,
  maskable: boolean
): Buffer {
  const s = Math.max(32, Math.min(1024, Math.round(size)));
  const palette = pickAppAccentColor(appName);
  const initials = extractAppInitials(appName);
  const bgRgb = hexToRgb(palette.bg);
  const surfRgb = hexToRgb(palette.surface);
  const accentRgb = palette.rgb;
  const textRgb = hexToRgb(palette.text);

  const badgeRatio = maskable ? 0.58 : 0.74;
  const badgeHalf = (s * badgeRatio) / 2;
  const badgeRadius = badgeHalf * 0.48;
  const borderWidth = Math.max(2, s * 0.018);
  const center = s / 2;
  const glowCy = s * 0.4;
  const glowRadius = s * 0.58;

  // Build world-space stroke segments for 1 or 2 initials
  const segments: Array<[number, number, number, number]> = [];
  const charCount = initials.length;
  const glyphHeight = badgeHalf * 0.92;
  const glyphWidth = charCount > 1 ? badgeHalf * 0.58 : badgeHalf * 0.72;
  const gap = charCount > 1 ? badgeHalf * 0.16 : 0;
  const totalWidth = charCount * glyphWidth + (charCount - 1) * gap;
  const startX = center - totalWidth / 2;
  const startY = center - glyphHeight / 2;
  const strokeHalf = Math.max(1.8, badgeHalf * (charCount > 1 ? 0.088 : 0.1));

  for (let i = 0; i < charCount; i++) {
    const ch = initials[i];
    const strokes = GLYPHS[ch] || GLYPHS.A;
    const ox = startX + i * (glyphWidth + gap);
    for (const [x1, y1, x2, y2] of strokes) {
      segments.push([
        ox + x1 * glyphWidth,
        startY + y1 * glyphHeight,
        ox + x2 * glyphWidth,
        startY + y2 * glyphHeight,
      ]);
    }
  }

  // Filter byte (0) + RGBA per pixel per row
  const stride = 1 + s * 4;
  const raw = Buffer.alloc(stride * s);

  for (let y = 0; y < s; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // None filter
    const py = y + 0.5;
    for (let x = 0; x < s; x++) {
      const px = x + 0.5;
      const idx = rowOffset + 1 + x * 4;

      // Full-bleed dark background + radial accent glow
      const glowDist = Math.hypot(px - center, py - glowCy) / glowRadius;
      const glowAlpha = Math.max(0, 1 - glowDist) * 0.48;
      raw[idx] = Math.round(bgRgb[0] * (1 - glowAlpha) + accentRgb[0] * glowAlpha);
      raw[idx + 1] = Math.round(bgRgb[1] * (1 - glowAlpha) + accentRgb[1] * glowAlpha);
      raw[idx + 2] = Math.round(bgRgb[2] * (1 - glowAlpha) + accentRgb[2] * glowAlpha);
      raw[idx + 3] = 255;

      // Inner rounded badge
      const dBadge = roundedRectSdf(px, py, center, center, badgeHalf, badgeRadius);
      if (dBadge < 1.2) {
        const badgeAlpha = Math.max(0, Math.min(1, 0.8 - dBadge));
        const diag = Math.max(0, Math.min(1, ((px - (center - badgeHalf)) + (py - (center - badgeHalf))) / (badgeHalf * 4)));
        const br = Math.round(surfRgb[0] * (1 - diag) + 14 * diag);
        const bg = Math.round(surfRgb[1] * (1 - diag) + 14 * diag);
        const bb = Math.round(surfRgb[2] * (1 - diag) + 21 * diag);
        blendPixel(raw, idx, br, bg, bb, badgeAlpha);

        // Accent border ring around the badge
        const ringDist = Math.abs(dBadge + borderWidth * 0.45) - borderWidth * 0.5;
        if (ringDist < 1) {
          blendPixel(raw, idx, accentRgb[0], accentRgb[1], accentRgb[2], Math.max(0, Math.min(1, 0.8 - ringDist)));
        }

        // Geometric monogram initials
        if (
          px >= startX - strokeHalf - 2 &&
          px <= startX + totalWidth + strokeHalf + 2 &&
          py >= startY - strokeHalf - 2 &&
          py <= startY + glyphHeight + strokeHalf + 2
        ) {
          let minD = Infinity;
          for (let k = 0; k < segments.length; k++) {
            const seg = segments[k];
            const d = distToSegment(px, py, seg[0], seg[1], seg[2], seg[3]);
            if (d < minD) minD = d;
          }
          const edge = minD - strokeHalf;
          if (edge < 1.0) {
            blendPixel(raw, idx, textRgb[0], textRgb[1], textRgb[2], Math.max(0, Math.min(1, 0.85 - edge)));
          }
        }
      }
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(s, 0);
  ihdr.writeUInt32BE(s, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates a crisp 1024x500 PNG Google Play Feature Graphic & OpenGraph social card
 * using zero external dependencies.
 */
export function generateFeatureGraphicPng(appName: string): Buffer {
  const w = 1024;
  const h = 500;
  const palette = pickAppAccentColor(appName);
  const initials = extractAppInitials(appName);
  const bgRgb = hexToRgb(palette.bg);
  const surfRgb = hexToRgb(palette.surface);
  const accentRgb = palette.rgb;
  const textRgb = hexToRgb(palette.text);

  const badgeCx = 216;
  const badgeCy = 250;
  const badgeHalf = 112;
  const badgeRadius = 46;
  const borderWidth = 6;

  // Build monogram segments inside left badge
  const segments: Array<[number, number, number, number]> = [];
  const charCount = initials.length;
  const glyphHeight = badgeHalf * 0.92;
  const glyphWidth = charCount > 1 ? badgeHalf * 0.58 : badgeHalf * 0.72;
  const gap = charCount > 1 ? badgeHalf * 0.16 : 0;
  const totalWidth = charCount * glyphWidth + (charCount - 1) * gap;
  const startX = badgeCx - totalWidth / 2;
  const startY = badgeCy - glyphHeight / 2;
  const strokeHalf = badgeHalf * (charCount > 1 ? 0.088 : 0.1);

  for (let i = 0; i < charCount; i++) {
    const strokes = GLYPHS[initials[i]] || GLYPHS.A;
    const ox = startX + i * (glyphWidth + gap);
    for (const [x1, y1, x2, y2] of strokes) {
      segments.push([
        ox + x1 * glyphWidth,
        startY + y1 * glyphHeight,
        ox + x2 * glyphWidth,
        startY + y2 * glyphHeight,
      ]);
    }
  }

  // Stylized orbital satellite rings & signal dots on the right side
  const mapCx = 740;
  const mapCy = 250;

  const stride = 1 + w * 4;
  const raw = Buffer.alloc(stride * h);

  for (let y = 0; y < h; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0;
    const py = y + 0.5;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      const idx = rowOffset + 1 + x * 4;

      const g1 = Math.max(0, 1 - Math.hypot(px - badgeCx, py - badgeCy) / 480) * 0.42;
      const g2 = Math.max(0, 1 - Math.hypot(px - mapCx, py - mapCy) / 360) * 0.28;
      const glow = Math.min(0.6, g1 + g2);
      raw[idx] = Math.round(bgRgb[0] * (1 - glow) + accentRgb[0] * glow);
      raw[idx + 1] = Math.round(bgRgb[1] * (1 - glow) + accentRgb[1] * glow);
      raw[idx + 2] = Math.round(bgRgb[2] * (1 - glow) + accentRgb[2] * glow);
      raw[idx + 3] = 255;

      // Subtle satellite grid lines
      if (x % 64 === 0 || y % 64 === 0) {
        blendPixel(raw, idx, accentRgb[0], accentRgb[1], accentRgb[2], 0.08);
      }

      // Concentric geofence rings on right side
      const rd = Math.hypot(px - mapCx, py - mapCy);
      for (const ringR of [78, 138, 198]) {
        const ringEdge = Math.abs(rd - ringR) - 1.2;
        if (ringEdge < 1) {
          blendPixel(raw, idx, accentRgb[0], accentRgb[1], accentRgb[2], Math.max(0, 0.55 - ringEdge * 0.4));
        }
      }
      if (rd < 16) {
        blendPixel(raw, idx, textRgb[0], textRgb[1], textRgb[2], Math.max(0, Math.min(1, 1 - (rd - 12) / 4)));
      }

      // Left app icon badge
      const dBadge = roundedRectSdf(px, py, badgeCx, badgeCy, badgeHalf, badgeRadius);
      if (dBadge < 1.2) {
        const badgeAlpha = Math.max(0, Math.min(1, 0.8 - dBadge));
        blendPixel(raw, idx, surfRgb[0], surfRgb[1], surfRgb[2], badgeAlpha);
        const ringDist = Math.abs(dBadge + borderWidth * 0.45) - borderWidth * 0.5;
        if (ringDist < 1) {
          blendPixel(raw, idx, accentRgb[0], accentRgb[1], accentRgb[2], Math.max(0, Math.min(1, 0.8 - ringDist)));
        }
        if (
          px >= startX - strokeHalf - 2 &&
          px <= startX + totalWidth + strokeHalf + 2 &&
          py >= startY - strokeHalf - 2 &&
          py <= startY + glyphHeight + strokeHalf + 2
        ) {
          let minD = Infinity;
          for (let k = 0; k < segments.length; k++) {
            const seg = segments[k];
            const d = distToSegment(px, py, seg[0], seg[1], seg[2], seg[3]);
            if (d < minD) minD = d;
          }
          const edge = minD - strokeHalf;
          if (edge < 1.0) {
            blendPixel(raw, idx, textRgb[0], textRgb[1], textRgb[2], Math.max(0, Math.min(1, 0.85 - edge)));
          }
        }
      }
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
