/**
 * @file src/themes/liquid-glass/refractionMap.ts
 * @description 液态玻璃光学引擎：基于圆角矩形 SDF 倒角高度场与斯涅尔折射定律，生成 SVG feDisplacementMap 位移贴图与防色带微噪点纹理
 * @module 液态玻璃显示风格模块
 */

export type GlassLensBucket = 'pill' | 'btn' | 'tab' | 'panel' | 'modal';

export interface LensProfile {
  id: GlassLensBucket;
  width: number;
  height: number;
  radius: number;
  /** 倒角过渡宽度（像素），仅边缘此宽度内发生折射弯曲，中心保持零变形以保证文字锐利 */
  bevel: number;
  /** 玻璃折射率（光学玻璃约 1.45~1.52） */
  ior: number;
  /** SVG feDisplacementMap 缩放强度 */
  scale: number;
  /** 边缘 RGB 微色散分离差值 */
  dispersion: number;
}

export const LENS_PROFILES: Record<GlassLensBucket, LensProfile> = {
  pill: {
    id: 'pill',
    width: 240,
    height: 44,
    radius: 22,
    bevel: 14,
    ior: 1.5,
    scale: 18,
    dispersion: 1.6,
  },
  btn: {
    id: 'btn',
    width: 120,
    height: 36,
    radius: 10,
    bevel: 11,
    ior: 1.48,
    scale: 14,
    dispersion: 1.2,
  },
  tab: {
    id: 'tab',
    width: 168,
    height: 34,
    radius: 9,
    bevel: 10,
    ior: 1.47,
    scale: 12,
    dispersion: 1.0,
  },
  panel: {
    id: 'panel',
    width: 280,
    height: 300,
    radius: 16,
    bevel: 18,
    ior: 1.48,
    scale: 20,
    dispersion: 1.5,
  },
  modal: {
    id: 'modal',
    width: 520,
    height: 360,
    radius: 20,
    bevel: 22,
    ior: 1.49,
    scale: 22,
    dispersion: 1.8,
  },
};

const displacementCache = new Map<GlassLensBucket, string>();
let grainCache: string | null = null;

/**
 * 计算点 (px, py) 到中心位于原点、半尺寸 (hw, hh)、圆角半径 r 的圆角矩形的有向距离与近似外法线
 */
export function roundedRectSDF(
  px: number,
  py: number,
  hw: number,
  hh: number,
  r: number
): { dist: number; nx: number; ny: number } {
  const safeR = Math.max(0, Math.min(r, hw, hh));
  const ix = Math.max(0.0001, hw - safeR);
  const iy = Math.max(0.0001, hh - safeR);

  const ax = Math.abs(px) - ix;
  const ay = Math.abs(py) - iy;

  const ox = Math.max(ax, 0);
  const oy = Math.max(ay, 0);
  const outsideLen = Math.hypot(ox, oy);
  const insideDist = Math.min(Math.max(ax, ay), 0);
  const dist = outsideLen + insideDist - safeR;

  let nx = 0;
  let ny = 0;
  const sx = px < 0 ? -1 : 1;
  const sy = py < 0 ? -1 : 1;

  if (outsideLen > 0.0001) {
    nx = (ox / outsideLen) * sx;
    ny = (oy / outsideLen) * sy;
  } else if (ax > ay) {
    nx = sx;
    ny = 0;
  } else {
    nx = 0;
    ny = sy;
  }

  return { dist, nx, ny };
}

/**
 * 根据距内边界距离 d、倒角宽度 bevel 与折射率 ior，计算斯涅尔折射归一化位移矢量
 * 中心平坦区 (d >= bevel) 返回 (0, 0)，确保文本无任何光学畸变
 */
export function computeBevelRefraction(
  distToEdge: number,
  bevel: number,
  ior: number,
  nx: number,
  ny: number
): { dx: number; dy: number } {
  if (distToEdge <= 0 || distToEdge >= bevel || bevel <= 0) {
    return { dx: 0, dy: 0 };
  }

  // t: 0 (最外沿) -> 1 (进入平坦中心)
  const t = distToEdge / bevel;
  const u = 1 - t;
  // 光学穹顶弧面 h(t) = sqrt(1 - (1 - t)^2)，求其斜率 dh/dt = u / sqrt(1 - u^2)
  const denom = Math.max(0.18, Math.sqrt(Math.max(0, 1 - u * u)));
  const slope = Math.min(4.2, u / denom);

  // 简化入射角（垂直观察视角）与斯涅尔定律折射偏折量
  const thetaI = Math.atan(slope);
  const sinThetaT = Math.min(0.99, Math.sin(thetaI) / Math.max(1.01, ior));
  const thetaT = Math.asin(sinThetaT);
  const deflection = Math.sin(thetaI - thetaT);

  // 使用柔和边缘衰减防止最外圈 1px 出现硬锯齿
  const smoothEdge = Math.sin(Math.min(1, t / 0.14) * (Math.PI / 2));
  const magnitude = Math.max(-1, Math.min(1, deflection * 1.45 * smoothEdge));

  return {
    dx: nx * magnitude,
    dy: ny * magnitude,
  };
}

/**
 * 生成指定透镜桶的 RGBA 位移贴图原始字节数据（R=X偏移, G=Y偏移, 128=中性无偏移）
 */
export function buildDisplacementPixels(profile: LensProfile): Uint8ClampedArray {
  const { width, height, radius, bevel, ior } = profile;
  const data = new Uint8ClampedArray(width * height * 4);
  const hw = width / 2;
  const hh = height / 2;

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - hh;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hw;
      const { dist, nx, ny } = roundedRectSDF(px, py, hw, hh, radius);
      const distInside = -dist;
      const { dx, dy } = computeBevelRefraction(distInside, bevel, ior, nx, ny);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round(128 + dx * 127);
      data[idx + 1] = Math.round(128 + dy * 127);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  return data;
}

/**
 * 获取或离屏构建指定规格的 PNG 位移贴图 DataURL（带内存缓存，零重复计算）
 */
export function getDisplacementMapDataUrl(bucket: GlassLensBucket): string {
  const cached = displacementCache.get(bucket);
  if (cached) return cached;

  if (typeof document === 'undefined') return '';
  const profile = LENS_PROFILES[bucket];
  const canvas = document.createElement('canvas');
  canvas.width = profile.width;
  canvas.height = profile.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const imgData = ctx.createImageData(profile.width, profile.height);
  imgData.data.set(buildDisplacementPixels(profile));
  ctx.putImageData(imgData, 0, 0);

  const url = canvas.toDataURL('image/png');
  displacementCache.set(bucket, url);
  return url;
}

/**
 * 生成极轻量的无缝单色噪点纹理，用于消除氛围渐变色带并增强真实磨砂颗粒质感
 */
export function getNoiseGrainDataUrl(): string {
  if (grainCache) return grainCache;
  if (typeof document === 'undefined') return '';

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const imgData = ctx.createImageData(size, size);
  const d = imgData.data;
  // 使用固定种子伪随机数保证视觉稳定无闪烁
  let seed = 133791;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < d.length; i += 4) {
    const v = Math.round(rand() * 255);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 20;
  }

  ctx.putImageData(imgData, 0, 0);
  grainCache = canvas.toDataURL('image/png');
  return grainCache;
}
