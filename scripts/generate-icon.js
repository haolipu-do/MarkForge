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

  return encodeRgbaToPng(rawData);
}

/**
 * 将 RGBA 原始像素缓冲编码为 256x256 PNG 文件缓冲
 */
function encodeRgbaToPng(rawData) {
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
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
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
 * 绘制与应用暗黑工作室视觉语言一致的 Markdown 文档图标（深邃暗色折角纸张 + 文本横线 + 天青 #38BDF8 M↓ 玻璃徽章）
 */
function makeFilePng() {
  const rawData = Buffer.alloc(height * (width * 4 + 1));
  let offset = 0;

  const left = 38;
  const right = 218;
  const top = 14;
  const bottom = 242;
  const foldX = 162;
  const foldY = 70;
  const radius = 16;

  const inSheet = (px, py) => {
    if (!inRoundRect(px, py, left, top, right, bottom, radius)) return false;
    // 裁掉右上角折角外部区域
    if (px > foldX && py < foldY && (px - foldX) > (py - top)) return false;
    return true;
  };

  for (let y = 0; y < height; y++) {
    rawData[offset++] = 0; // 滤波类型：无
    for (let x = 0; x < width; x++) {
      const inside = inSheet(x, y);
      if (!inside) {
        // 柔和边缘微投影
        const inShadow = inSheet(x - 2, y - 3);
        if (inShadow) {
          rawData[offset++] = 6;
          rawData[offset++] = 10;
          rawData[offset++] = 18;
          rawData[offset++] = 48;
        } else {
          rawData[offset++] = 0;
          rawData[offset++] = 0;
          rawData[offset++] = 0;
          rawData[offset++] = 0;
        }
        continue;
      }

      const inFlap = x >= foldX && y <= foldY && (x - foldX) <= (y - top);
      const isBorder =
        !inSheet(x - 2, y) ||
        !inSheet(x + 2, y) ||
        !inSheet(x, y - 2) ||
        !inSheet(x, y + 2);

      // 与应用图标一致的深邃工作室暗色渐变 (#141620 至 #232a3e)
      let r = Math.floor(20 + (x / width) * 15);
      let g = Math.floor(22 + (y / height) * 20);
      let b = Math.floor(32 + ((x + y) / (width * 2)) * 30);

      if (isBorder) {
        // 暗调冷灰描边，顶部微带天青光泽 (#3F4E68)
        const topGlow = Math.max(0, 1 - (y - top) / 140);
        r = Math.round(56 + topGlow * 14);
        g = Math.round(66 + topGlow * 28);
        b = Math.round(86 + topGlow * 42);
      } else if (inFlap) {
        // 折角三角区域及折痕高光边缘
        const isFlapEdge = x <= foldX + 2 || y >= foldY - 2;
        if (isFlapEdge) {
          r = 74;
          g = 94;
          b = 122;
        } else {
          r = 46;
          g = 56;
          b = 76;
        }
      } else {
        // 折角下方的柔和阴影条
        if (x >= foldX && y > foldY && y <= foldY + 5) {
          r = Math.max(10, r - 8);
          g = Math.max(12, g - 8);
          b = Math.max(18, b - 10);
        }

        // 顶部标题重音条（亮天青色 #38BDF8）
        if (inRoundRect(x, y, 62, 44, 134, 52, 4)) {
          r = 56;
          g = 189;
          b = 248;
        } else if (inRoundRect(x, y, 62, 68, 146, 75, 3)) {
          // 次级标题线 (#94A3B8)
          r = 148;
          g = 163;
          b = 184;
        } else if (inRoundRect(x, y, 62, 90, 194, 97, 3) || inRoundRect(x, y, 62, 112, 174, 119, 3)) {
          // 正文排版细线 (#526077)
          r = 82;
          g = 96;
          b = 119;
        }

        // 下部暗调天青玻璃徽章（深青底 + #38BDF8 细边框 + 亮天青 M↓ 标志）
        if (inRoundRect(x, y, 60, 146, 196, 212, 12)) {
          const inBadgeInner = inRoundRect(x, y, 62, 148, 194, 210, 10);
          if (!inBadgeInner) {
            // 2px 亮天青边框 (#38BDF8)
            r = 56;
            g = 189;
            b = 248;
          } else {
            // 半透感深海青底色 (#0F2B3F)
            r = 15;
            g = 43;
            b = 63;

            // 徽章内亮天青色 "M" 与向下箭头 "↓" (#38BDF8)
            const inMLeft = x >= 80 && x <= 88 && y >= 161 && y <= 197;
            const inMRight = x >= 118 && x <= 126 && y >= 161 && y <= 197;
            const inMDiagL = x >= 84 && x <= 103 && y >= 161 && Math.abs(y - (162 + (x - 84) * 1.25)) <= 4.2;
            const inMDiagR = x >= 103 && x <= 122 && y >= 161 && Math.abs(y - (186 - (x - 103) * 1.25)) <= 4.2;
            const inArrowStem = x >= 158 && x <= 166 && y >= 161 && y <= 187;
            const inArrowHead = y >= 183 && y <= 198 && Math.abs(x - 162) <= (198 - y) * 1.15;

            if (inMLeft || inMRight || inMDiagL || inMDiagR || inArrowStem || inArrowHead) {
              r = 56;
              g = 189;
              b = 248;
            }
          }
        }
      }

      rawData[offset++] = r;
      rawData[offset++] = g;
      rawData[offset++] = b;
      rawData[offset++] = 255;
    }
  }

  return encodeRgbaToPng(rawData);
}

const pngBuffer = makePng();
const filePngBuffer = makeFilePng();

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
fs.writeFileSync(path.join(dir, 'file-icon.ico'), makeIco(filePngBuffer));

console.log('256x256 App & Document PNG/ICO created successfully!');
