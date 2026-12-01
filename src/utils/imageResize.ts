/**
 * @file src/utils/imageResize.ts
 * @description 解析与写入基于标准 Markdown alt 后缀（`![alt|420](src)` / `![alt|50%](src)`）的图片自由缩放尺寸工具
 * @module 图片缩放排版模块
 */

const ALT_SIZE_SUFFIX_RE = /\|(\d+(?:\.\d+)?%|\d+(?:px)?)$/i;

export interface ParsedImageAlt {
  cleanAlt: string;
  size: string | null;
}

/**
 * Extracts trailing `|width` / `|percent%` size metadata from an image `alt` string.
 */
export function parseImageSizeFromAlt(alt: string): ParsedImageAlt {
  const raw = alt || '';
  const match = raw.match(ALT_SIZE_SUFFIX_RE);
  if (!match) {
    return { cleanAlt: raw, size: null };
  }
  const token = match[1];
  const cleanAlt = raw.slice(0, match.index);
  if (token.endsWith('%')) {
    return { cleanAlt, size: token };
  }
  const numeric = token.replace(/px$/i, '');
  return { cleanAlt, size: `${numeric}px` };
}

/**
 * Formats an image `alt` string with an optional target size (`420px` -> `|420`, `50%` -> `|50%`, `null` -> reset).
 */
export function formatAltWithSize(alt: string, size: string | null): string {
  const { cleanAlt } = parseImageSizeFromAlt(alt);
  if (!size) return cleanAlt;
  const trimmed = size.trim();
  if (!trimmed) return cleanAlt;
  if (trimmed.endsWith('%')) {
    return `${cleanAlt}|${trimmed}`;
  }
  const pxVal = Math.max(40, Math.round(parseFloat(trimmed)));
  if (!Number.isFinite(pxVal)) return cleanAlt;
  return `${cleanAlt}|${pxVal}`;
}

/**
 * Applies `alt` size metadata onto all `<img>` elements inside an editor or export container.
 */
export function applyImageSizesInContainer(container: HTMLElement | null): void {
  if (!container) return;
  container.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    const { size } = parseImageSizeFromAlt(img.getAttribute('alt') || '');
    if (size) {
      img.style.width = size;
      img.style.height = 'auto';
      img.style.maxHeight = 'none';
      img.dataset.mfSize = size;
    } else if (!img.getAttribute('width')) {
      if (img.dataset.mfSize) {
        img.style.width = '';
        img.style.height = '';
        img.style.maxHeight = '';
        delete img.dataset.mfSize;
      }
    }
  });
}
