/**
 * @file scripts/generate-icon.js
 * @description 使用纯 Node.js 与 zlib 编程生成 MarkForge 圆角深色应用图标 PNG 及多尺寸 ICO 资源文件
 * @module 构建与打包脚本
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const width = 256;
const height = 256;

function makePng() {
  const rawData = Buffer.alloc(height * (width * 4 + 1));
  let offset = 0;

  for (let y = 0; y < height; y++) {
    rawData[offset++] = 0; // 滤波类型：无
    for (let x = 0; x < width; x++) {
      // 圆角矩形遮罩（圆角半径 40）
      const dx = Math.min(x, width - 1 - x);
      const dy = Math.min(y, height - 1 - y);
      const cornerDist = Math.max(0, 40 - dx) ** 2 + Math.max(0, 40 - dy) ** 2;
      const isInside = cornerDist <= 40 * 40;

      if (!isInside) {
        rawData[offset++] = 0;
        rawData[offset++] = 0;
        rawData[offset++] = 0;
        rawData[offset++] = 0;
        continue;
      }

      // 深邃暗色渐变背景 (#121216 至 #1e1e28)
      let r = Math.floor(20 + (x / width) * 15);
      let g = Math.floor(22 + (y / height) * 20);
      let b = Math.floor(32 + ((x + y) / (width * 2)) * 30);

      // 绘制 "M" 标志
      // 左侧竖柱：x 位于 [60, 84]，y 位于 [70, 190]
      // 右侧竖柱：x 位于 [172, 196]，y 位于 [70, 190]
      // 左侧斜边：[84, 128]
      // 右侧斜边：[128, 172]
      const inLeftBar = x >= 60 && x <= 84 && y >= 70 && y <= 190;
      const inRightBar = x >= 172 && x <= 196 && y >= 70 && y <= 190;
      const inLeftDiag = x >= 84 && x <= 128 && Math.abs(y - (70 + (x - 84) * 1.8)) <= 12;
      const inRightDiag = x >= 128 && x <= 172 && Math.abs(y - (150 - (x - 128) * 1.8)) <= 12;

      if (inLeftBar || inRightBar || inLeftDiag || inRightDiag) {
        // 亮天青色 (#38BDF8)
        r = 56;
        g = 189;
        b = 248;
      }

      rawData[offset++] = r;
      rawData[offset++] = g;
      rawData[offset++] = b;
      rawData[offset++] = 255;
    }
  }

  return encodeRgbaRawWithFilterToPng(rawData);
}

/**
 * 将指定尺寸的 RGBA 原始像素缓冲（无行首滤波字节）编码为 PNG 文件缓冲
 */
function encodeRgbaToPng(rgba, w = width, h = height) {
  const rawData = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    const rowStart = y * (w * 4 + 1);
    rawData[rowStart] = 0; // 滤波类型：无
    rgba.copy(rawData, rowStart + 1, y * w * 4, (y + 1) * w * 4);
  }
  const deflated = zlib.deflateSync(rawData);

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type);
    const combined = Buffer.concat([typeBuf, data]);
    const crc = crc32(combined);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc >>> 0, 0);
    return Buffer.concat([len, combined, crcBuf]);
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let j = 0; j < 8; j++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }
    return c ^ 0xffffffff;
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(w, 0);
  ihdrData.writeUInt32BE(h, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6;
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdrData),
    chunk('IDAT', deflated),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeRgbaRawWithFilterToPng(rawData) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    rawData.copy(rgba, y * width * 4, y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1));
  }
  return encodeRgbaToPng(rgba, width, height);
}

/**
 * 判断像素是否落在指定圆角矩形内部
 */
function inRoundRect(px, py, x1, y1, x2, y2, r) {
  if (px < x1 || px > x2 || py < y1 || py > y2) return false;
  const dx = Math.min(px - x1, x2 - px);
  const dy = Math.min(py - y1, y2 - py);
  if (dx < r && dy < r) {
    return (r - dx) ** 2 + (r - dy) ** 2 <= r * r;
  }
  return true;
}

/**
 * 判断点 (px, py) 是否位于多边形内部（射线法）
 */
function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * 计算点到圆角矩形的有向距离（内部为负，外部为正）
 */
function sdRoundRect(px, py, x1, y1, x2, y2, r) {
  const cx = (x1 + x2) * 0.5;
  const cy = (y1 + y2) * 0.5;
  const hw = (x2 - x1) * 0.5 - r;
  const hh = (y2 - y1) * 0.5 - r;
  const dx = Math.abs(px - cx) - hw;
  const dy = Math.abs(py - cy) - hh;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

const MD_M_POLYGON = [
  [-50, -44],
  [-24, -44],
  [0, 6],
  [24, -44],
  [50, -44],
  [50, 44],
  [30, 44],
  [30, -10],
  [8, 30],
  [-8, 30],
  [-30, -10],
  [-30, 44],
  [-50, 44],
];

const TXT_X_DIAG1 = [
  [-21, -29],
  [-8, -29],
  [21, 29],
  [8, 29],
];

const TXT_X_DIAG2 = [
  [8, -29],
  [21, -29],
  [-8, 29],
  [-21, 29],
];

// 补偿斜体剪切 (skew=0.16) 后的视觉等宽 X 笔画
const DOCX_X_DIAG1 = [
  [41.2, -25],
  [50.7, -25],
  [74.7, 25],
  [65.2, 25],
];

const DOCX_X_DIAG2 = [
  [66.0, -25],
  [74.4, -25],
  [50.4, 25],
  [42.0, 25],
];

// JSON 字母 N 斜杠（补偿 skew=0.16 后与竖笔画等宽）
const JSON_N_DIAG = [
  [42.2, -25],
  [50.8, -25],
  [73.8, 25],
  [65.2, 25],
];

/**
 * 判断点 (u, v) 是否落在右侧圆角矩形内部（可分别指定左右圆角半径）
 */
function inAsymmetricRoundRect(u, v, x1, y1, x2, y2, rLeft, rRight) {
  if (u < x1 || u > x2 || v < y1 || v > y2) return false;
  if (u - x1 < rLeft) {
    const dx = x1 + rLeft - u;
    if (v - y1 < rLeft) {
      const dy = y1 + rLeft - v;
      if (dx * dx + dy * dy > rLeft * rLeft) return false;
    } else if (y2 - v < rLeft) {
      const dy = v - (y2 - rLeft);
      if (dx * dx + dy * dy > rLeft * rLeft) return false;
    }
  }
  if (x2 - u < rRight) {
    const dx = u - (x2 - rRight);
    if (v - y1 < rRight) {
      const dy = y1 + rRight - v;
      if (dx * dx + dy * dy > rRight * rRight) return false;
    } else if (y2 - v < rRight) {
      const dy = v - (y2 - rRight);
      if (dx * dx + dy * dy > rRight * rRight) return false;
    }
  }
  return true;
}

/**
 * 判断 256x256 坐标系中的采样点是否命中居中斜体字母（MD 为 "M"，TXT 为 "TXT"，DOCX 为 "DOCX"，JSON 为 "JSON"）
 */
function inDocumentGlyph(px, py, variant) {
  const cx = 128;
  const cy = 134;
  const skew = 0.16;
  const v = py - cy;
  const u = (px - cx) + skew * v;

  if (variant === 'md') {
    return pointInPolygon(u, v, MD_M_POLYGON);
  }

  if (variant === 'json') {
    const hh = 25;
    const ohh = 25.5;
    const sx = 7.8;
    const sy = 7.2;

    // 字母 J：右侧竖柱 + 底部圆润弯钩
    if (u >= -51.8 && u <= -44 && v >= -hh && v <= 12) {
      return true;
    }
    if (
      v >= 10 &&
      inRoundRect(u, v, -71, -2, -44, ohh, 13.5) &&
      !inRoundRect(u, v, -71 + sx, -2, -44 - sx, ohh - sy, 5.7)
    ) {
      return true;
    }

    // 字母 S：上下双胶囊圆环错位切口 + 中横桥接（下环略宽增强重心稳重感）
    const topBowl =
      inRoundRect(u, v, -34.5, -ohh, -7.5, 3.5, 13.2) &&
      !inRoundRect(u, v, -34.5 + 7.6, -ohh + sy, -7.5 - 7.6, 3.5 - sy, 5.8) &&
      !(u > -19.5 && v > -10.5);
    const botBowl =
      inRoundRect(u, v, -35.5, -3.5, -6.5, ohh, 13.2) &&
      !inRoundRect(u, v, -35.5 + 7.6, -3.5 + sy, -6.5 - 7.6, ohh - sy, 5.8) &&
      !(u < -22.5 && v < 10.5);
    const midBridge = u >= -23.5 && u <= -18.5 && v >= -3.5 && v <= 3.5;
    if (topBowl || botBowl || midBridge) {
      return true;
    }

    // 字母 O：光学微放大胶囊圆环
    if (
      inRoundRect(u, v, 2, -ohh, 34, ohh, 16) &&
      !inRoundRect(u, v, 2 + sx, -ohh + 7.5, 34 - sx, ohh - 7.5, 8.2)
    ) {
      return true;
    }

    // 字母 N：左右竖柱 + 补偿斜率斜杠
    if (u >= 42 && u <= 42 + sx && v >= -hh && v <= hh) return true;
    if (u >= 74 - sx && u <= 74 && v >= -hh && v <= hh) return true;
    if (pointInPolygon(u, v, JSON_N_DIAG)) return true;

    return false;
  }

  if (variant === 'docx') {
    const hh = 25;
    const sx = 7.8;
    const sy = 7.5;

    // 字母 D：左侧平直微圆角，右侧大圆角
    if (
      inAsymmetricRoundRect(u, v, -74, -hh, -42, hh, 1.5, 16) &&
      !inAsymmetricRoundRect(u, v, -74 + sx, -hh + sy, -42 - sx, hh - sy, 0.5, 8.2)
    ) {
      return true;
    }

    // 字母 O：光学微放大胶囊圆环
    const ohh = 25.5;
    if (
      inRoundRect(u, v, -34, -ohh, -2, ohh, 16) &&
      !inRoundRect(u, v, -34 + sx, -ohh + sy, -2 - sx, ohh - sy, 8.2)
    ) {
      return true;
    }

    // 字母 C：基于胶囊圆环裁切右侧开口（带轻微斜切增强动感）
    if (
      inRoundRect(u, v, 6, -ohh, 36, ohh, 15) &&
      !inRoundRect(u, v, 6 + sx, -ohh + sy, 36 - sx, ohh - sy, 7.2)
    ) {
      const cutOpen = u > 22 && Math.abs(v) < 9.5 + (u - 22) * 0.18;
      if (!cutOpen) return true;
    }

    // 字母 X
    if (pointInPolygon(u, v, DOCX_X_DIAG1) || pointInPolygon(u, v, DOCX_X_DIAG2)) {
      return true;
    }

    return false;
  }

  // 左侧 T
  if (u >= -68 && u <= -28 && v >= -29 && v <= -18) return true;
  if (u >= -54 && u <= -42 && v >= -29 && v <= 29) return true;
  // 中间 X
  if (pointInPolygon(u, v, TXT_X_DIAG1) || pointInPolygon(u, v, TXT_X_DIAG2)) return true;
  // 右侧 T
  if (u >= 28 && u <= 68 && v >= -29 && v <= -18) return true;
  if (u >= 42 && u <= 54 && v >= -29 && v <= 29) return true;

  return false;
}

/**
 * 渲染极简现代风文件图标（圆角深色卡面 + 右上角折角 + 居中斜体标识），支持任意目标尺寸与超采样抗锯齿
 * @param {'md' | 'txt' | 'docx' | 'json'} variant 图标变体：'md' 为深海蓝+亮天青 M，'txt' 为暖炭灰+琥珀橙 TXT，'docx' 为 Word 皇家蓝+纯白 DOCX，'json' 为深青碧+亮青 JSON
 * @param {number} size 输出边长（如 256, 64, 48, 32, 16）
 * @returns {Buffer} 紧致排列的 RGBA 像素缓冲 (size * size * 4)
 */
function renderSheetIconRgba(variant = 'md', size = 256) {
  const isTxt = variant === 'txt';
  const isDocx = variant === 'docx';
  const isJson = variant === 'json';
  const rgba = Buffer.alloc(size * size * 4);

  const left = 26;
  const right = 230;
  const top = 20;
  const bottom = 236;
  const radius = 30;
  const foldSize = 54;
  const foldX = right - foldSize; // 176
  const foldY = top + foldSize;   // 74
  const flapR = 12;

  const inSheet = (px, py) => {
    if (!inRoundRect(px, py, left, top, right, bottom, radius)) return false;
    if (px > foldX && py < foldY && (px - foldX) > (py - top)) return false;
    return true;
  };

  const inFlap = (px, py) => {
    if (px < foldX || py > foldY) return false;
    if ((px - foldX) > (py - top)) return false;
    if (px < foldX + flapR && py > foldY - flapR) {
      const dx = foldX + flapR - px;
      const dy = py - (foldY - flapR);
      if (dx * dx + dy * dy > flapR * flapR) return false;
    }
    return true;
  };

  const samplePixel = (px, py) => {
    if (!inSheet(px, py)) {
      // 卡面外部：计算柔和底部环境投影（避开右上角被裁切部分）
      const sdBase = sdRoundRect(px, py - 5, left, top, right, bottom, radius);
      const cutDiag = (px - foldX) - ((py - 5) - top);
      const shadowDist = Math.max(sdBase, px > foldX && py - 5 < foldY ? cutDiag * 0.707 : -999);
      if (shadowDist < 15) {
        const t = Math.max(0, shadowDist);
        const alpha = Math.round(72 * Math.exp(-(t * t) / 36));
        return [8, 10, 16, alpha];
      }
      return [0, 0, 0, 0];
    }

    // 渐变基色
    const gx = (px - left) / (right - left);
    const gy = (py - top) / (bottom - top);
    const grad = gx * 0.45 + gy * 0.55;

    let r;
    let g;
    let b;

    if (inFlap(px, py)) {
      // 右上角折角纯色微渐变
      const flapT = Math.min(1, Math.max(0, (px - foldX) / foldSize * 0.5 + (py - top) / foldSize * 0.5));
      if (isTxt) {
        r = 172 - flapT * 24;
        g = 82 - flapT * 14;
        b = 22 - flapT * 6;
      } else if (isDocx) {
        // 冰川亮蓝折角 (#79B8FF -> #4D94F0)
        r = 121 - flapT * 44;
        g = 184 - flapT * 36;
        b = 255 - flapT * 15;
      } else if (isJson) {
        // 清澈青碧折角 (#2DD4BF -> #0891B2)
        r = 45 - flapT * 37;
        g = 212 - flapT * 67;
        b = 191 - flapT * 13;
      } else {
        r = 18 - flapT * 6;
        g = 122 - flapT * 20;
        b = 252 - flapT * 20;
      }
      // 折角外缘微高光
      if (px - foldX <= 1.6 || foldY - py <= 1.6) {
        r = Math.min(255, r + 12);
        g = Math.min(255, g + 12);
        b = Math.min(255, b + 12);
      }
      return [r, g, b, 255];
    }

    // 主体卡面深色渐变
    if (isTxt) {
      // 暖炭灰色 (#474340 -> #33302D)
      r = 71 - grad * 20;
      g = 67 - grad * 19;
      b = 64 - grad * 18;
    } else if (isDocx) {
      // Word 皇家蓝 (#1E5BC6 -> #103A86)
      r = 30 - grad * 14;
      g = 91 - grad * 33;
      b = 198 - grad * 64;
    } else if (isJson) {
      // 深青碧色 (#12464E -> #0A282E)
      r = 18 - grad * 8;
      g = 70 - grad * 30;
      b = 78 - grad * 32;
    } else {
      // 深邃藏青色 (#16233B -> #0C1526)
      r = 22 - grad * 10;
      g = 35 - grad * 14;
      b = 59 - grad * 21;
    }

    // 沿卡面轮廓顶部区域的柔和微高光（无断层）
    const sdCard = sdRoundRect(px, py, left, top, right, bottom, radius);
    if (sdCard > -2.0 && py < top + 36 && px < foldX) {
      const edgeT = (1 - Math.max(0, -sdCard) / 2.0) * Math.max(0, 1 - (py - top) / 36);
      r += edgeT * 16;
      g += edgeT * 16;
      b += edgeT * 18;
    }

    // 折角下方投射在纸面上的柔和暗影
    if (px >= foldX - 3 && py >= foldY - flapR && py <= foldY + 13) {
      const distY = py - foldY;
      if (distY >= -flapR && distY <= 13) {
        const horizMask = Math.min(1, Math.max(0, (px - (foldX - 3)) / 8));
        const vertFade = distY <= 0 ? 1 : Math.max(0, 1 - distY / 13);
        const shadowFactor = 1 - 0.42 * horizMask * (vertFade * vertFade);
        r *= shadowFactor;
        g *= shadowFactor;
        b *= shadowFactor;
      }
    }

    // 居中简洁斜体标识 ("M" / "TXT" / "DOCX" / "JSON")
    if (inDocumentGlyph(px, py, variant)) {
      const glyphGrad = Math.min(1, Math.max(0, (py - 88) / 92));
      if (isTxt) {
        // 温暖琥珀橙 (#FA9E1E -> #EE8A12)
        r = 250 - glyphGrad * 12;
        g = 158 - glyphGrad * 20;
        b = 30 - glyphGrad * 12;
      } else if (isDocx) {
        // 洁净霜白 (#FFFFFF -> #E6F0FF)
        r = 255 - glyphGrad * 25;
        g = 255 - glyphGrad * 15;
        b = 255;
      } else if (isJson) {
        // 明亮电光青 (#7CF0FF -> #22D3EE)
        r = 124 - glyphGrad * 90;
        g = 240 - glyphGrad * 29;
        b = 255 - glyphGrad * 17;
      } else {
        // 清澈亮天青 (#88CCFF -> #6FB8F8)
        r = 136 - glyphGrad * 25;
        g = 204 - glyphGrad * 20;
        b = 255 - glyphGrad * 7;
      }
    }

    return [r, g, b, 255];
  };

  // 超采样抗锯齿（Premultiplied Alpha 混合）
  const ss = size <= 48 ? 6 : 4;
  const invSamples = 1 / (ss * ss);
  const scale = width / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < ss; sy++) {
        const py = (y + (sy + 0.5) / ss) * scale;
        for (let sx = 0; sx < ss; sx++) {
          const px = (x + (sx + 0.5) / ss) * scale;
          const [sr, sg, sb, sa] = samplePixel(px, py);
          const aNorm = sa / 255;
          accR += sr * aNorm;
          accG += sg * aNorm;
          accB += sb * aNorm;
          accA += sa;
        }
      }

      const avgA = accA * invSamples;
      const idx = (y * size + x) * 4;
      if (avgA > 0.5) {
        const aNorm = avgA / 255;
        rgba[idx] = Math.min(255, Math.max(0, Math.round((accR * invSamples) / aNorm)));
        rgba[idx + 1] = Math.min(255, Math.max(0, Math.round((accG * invSamples) / aNorm)));
        rgba[idx + 2] = Math.min(255, Math.max(0, Math.round((accB * invSamples) / aNorm)));
        rgba[idx + 3] = Math.min(255, Math.max(0, Math.round(avgA)));
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return rgba;
}

function makeSheetIconPng(variant = 'md') {
  const rgba = renderSheetIconRgba(variant, 256);
  return encodeRgbaToPng(rgba, 256, 256);
}

/**
 * 将 RGBA 像素数据编码为 ICO 内嵌 32-bit BGRA DIB（含 BITMAPINFOHEADER + 自底向上像素 + 1bpp AND 掩码）
 */
function encodeRgbaToIcoDib(rgba, size) {
  const headerSize = 40;
  const xorSize = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andSize = andRowBytes * size;
  const buf = Buffer.alloc(headerSize + xorSize + andSize);

  buf.writeUInt32LE(headerSize, 0);
  buf.writeInt32LE(size, 4);
  buf.writeInt32LE(size * 2, 8);
  buf.writeUInt16LE(1, 12);
  buf.writeUInt16LE(32, 14);
  buf.writeUInt32LE(0, 16);
  buf.writeUInt32LE(xorSize, 20);

  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const srcIdx = (srcY * size + x) * 4;
      const dstIdx = headerSize + (y * size + x) * 4;
      const r = rgba[srcIdx];
      const g = rgba[srcIdx + 1];
      const b = rgba[srcIdx + 2];
      const a = rgba[srcIdx + 3];
      buf[dstIdx] = b;
      buf[dstIdx + 1] = g;
      buf[dstIdx + 2] = r;
      buf[dstIdx + 3] = a;

      if (a === 0) {
        const andIdx = headerSize + xorSize + y * andRowBytes + (x >> 3);
        buf[andIdx] |= 0x80 >> (x & 7);
      }
    }
  }

  return buf;
}

/**
 * 生成包含多分辨率（256 PNG + 64/48/32/16 DIB）的高清 ICO 图标文件
 */
function makeMultiSizeSheetIco(variant) {
  const entries = [
    { size: 256, data: encodeRgbaToPng(renderSheetIconRgba(variant, 256), 256, 256) },
    { size: 64, data: encodeRgbaToIcoDib(renderSheetIconRgba(variant, 64), 64) },
    { size: 48, data: encodeRgbaToIcoDib(renderSheetIconRgba(variant, 48), 48) },
    { size: 32, data: encodeRgbaToIcoDib(renderSheetIconRgba(variant, 32), 32) },
    { size: 16, data: encodeRgbaToIcoDib(renderSheetIconRgba(variant, 16), 16) },
  ];

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  const dirEntries = [];
  let dataOffset = 6 + entries.length * 16;

  for (const item of entries) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(item.size >= 256 ? 0 : item.size, 0);
    entry.writeUInt8(item.size >= 256 ? 0 : item.size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(item.data.length, 8);
    entry.writeUInt32LE(dataOffset, 12);
    dirEntries.push(entry);
    dataOffset += item.data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.data)]);
}

const pngBuffer = makePng();
const filePngBuffer = makeSheetIconPng('md');
const txtFilePngBuffer = makeSheetIconPng('txt');
const docxFilePngBuffer = makeSheetIconPng('docx');
const jsonFilePngBuffer = makeSheetIconPng('json');

// 生成封装 PNG 数据的多尺寸 ICO 图标文件
function makeIco(png) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // 保留位
  header.writeUInt16LE(1, 2); // 资源类型：图标
  header.writeUInt16LE(1, 4); // 图像数量：1

  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0); // 宽度 256 -> 记为 0
  entry.writeUInt8(0, 1); // 高度 256 -> 0
  entry.writeUInt8(0, 2); // 调色板颜色数
  entry.writeUInt8(0, 3); // 保留位
  entry.writeUInt16LE(1, 4); // 色彩平面数
  entry.writeUInt16LE(32, 6); // 每像素位数 (32-bit)
  entry.writeUInt32LE(png.length, 8); // 图像数据大小
  entry.writeUInt32LE(22, 12); // 图像数据偏移量

  return Buffer.concat([header, entry, png]);
}

const dir = path.join(__dirname, '../resources');
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

fs.writeFileSync(path.join(dir, 'icon.png'), pngBuffer);
fs.writeFileSync(path.join(dir, 'icon.ico'), makeIco(pngBuffer));
fs.writeFileSync(path.join(dir, 'file-icon.png'), filePngBuffer);
fs.writeFileSync(path.join(dir, 'file-icon.ico'), makeMultiSizeSheetIco('md'));
fs.writeFileSync(path.join(dir, 'txt-file-icon.png'), txtFilePngBuffer);
fs.writeFileSync(path.join(dir, 'txt-file-icon.ico'), makeMultiSizeSheetIco('txt'));
fs.writeFileSync(path.join(dir, 'docx-file-icon.png'), docxFilePngBuffer);
fs.writeFileSync(path.join(dir, 'docx-file-icon.ico'), makeMultiSizeSheetIco('docx'));
fs.writeFileSync(path.join(dir, 'json-file-icon.png'), jsonFilePngBuffer);
fs.writeFileSync(path.join(dir, 'json-file-icon.ico'), makeMultiSizeSheetIco('json'));

console.log('256x256 App & Document PNG/ICO created successfully!');
