/**
 * @file src/modules/docx-viewer/utils.ts
 * @description .docx 魔数校验、字数统计、大纲提取、页内只读检索高亮与 Markdown 副本提取纯函数
 * @module docx-viewer
 */
import type { DocxDocumentStats, DocxHeadingItem, DocxPreviewImageItem } from './types';

/**
 * 校验字节数组是否为合法 ZIP 容器头部（OOXML .docx 为基于 ZIP 的压缩包）
 */
export function isSupportedDocxBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.byteLength < 4) return false;
  // PK\x03\x04 (Local file header) 或 PK\x05\x06 (Empty archive EOCD)
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

/**
 * 判断文件是否为旧版 Word 97-2003 二进制复合文档（.doc）
 */
export function detectLegacyDocSignature(fileName: string, bytes?: Uint8Array | null): boolean {
  if (/\.doc$/i.test(fileName.trim())) return true;
  if (bytes && bytes.byteLength >= 4) {
    // OLE2 Compound File Magic: D0 CF 11 E0
    return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  }
  return false;
}

/**
 * 统一将传入的二进制载荷规范化为 Uint8Array
 */
export function normalizeBinaryData(input: ArrayBuffer | Uint8Array): Uint8Array {
  if (input instanceof Uint8Array) return input;
  return new Uint8Array(input);
}

/**
 * 格式化文件字节大小
 */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * 统计渲染文本的中英文词数、非空字符数与预估阅读时长
 */
export function computeDocxStats(text: string, sectionCount = 0): DocxDocumentStats {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return { words: 0, chars: 0, readTime: 0, sectionCount };
  }
  const chars = trimmed.replace(/\s+/g, '').length;
  const cjkCount = (trimmed.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) || []).length;
  const latinWords = (trimmed.replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length;
  const words = cjkCount + latinWords;
  const readTime = words > 0 ? Math.max(1, Math.ceil(words / 300)) : 0;
  return { words, chars, readTime, sectionCount };
}

/**
 * 从渲染后的 .docx DOM 中识别标题节点并标注定位属性
 */
export function extractDocxOutline(root: HTMLElement): DocxHeadingItem[] {
  const candidates = root.querySelectorAll<HTMLElement>(
    'h1, h2, h3, h4, h5, h6, p[class*="Heading"], p[class*="heading"], p[class*="Title"]'
  );
  const items: DocxHeadingItem[] = [];
  let idx = 0;

  candidates.forEach((el) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;

    let level = 1;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      level = Number(tag.slice(1));
    } else {
      const clsMatch = (el.className || '').match(/(?:Heading|heading)\s*([1-6])/);
      if (clsMatch) {
        level = Number(clsMatch[1]);
      } else if (/Title/i.test(el.className || '')) {
        level = 1;
      }
    }

    el.setAttribute('data-mf-docx-heading', String(idx));
    items.push({
      id: `docx-heading-${idx}`,
      level,
      text,
      index: idx,
    });
    idx++;
  });

  return items;
}

/**
 * 清除页内搜索高亮标签并合并相邻文本节点
 */
export function clearDocxSearchHighlights(root: HTMLElement): void {
  const marks = root.querySelectorAll<HTMLElement>('mark.mf-docx-search-hit');
  if (marks.length === 0) return;

  const touchedParents = new Set<Node>();
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    touchedParents.add(parent);
    const textNode = document.createTextNode(mark.textContent || '');
    parent.replaceChild(textNode, mark);
  });
  touchedParents.forEach((p) => {
    if (p instanceof HTMLElement || p instanceof Node) {
      p.normalize();
    }
  });
}

/**
 * 在只读 .docx DOM 中按查询词高亮所有文本命中项并返回命中的 <mark> 列表
 */
export function highlightDocxSearchMatches(root: HTMLElement, query: string): HTMLElement[] {
  clearDocxSearchHighlights(root);
  const trimmed = query.trim();
  if (!trimmed) return [];

  const needle = trimmed.toLowerCase();
  const needleLen = needle.length;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName.toLowerCase();
      if (tag === 'style' || tag === 'script' || tag === 'mark') {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !node.nodeValue.trim()) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let cur: Node | null;
  while ((cur = walker.nextNode())) {
    textNodes.push(cur as Text);
  }

  const hits: HTMLElement[] = [];
  const MAX_HITS = 500;

  for (const textNode of textNodes) {
    if (hits.length >= MAX_HITS) break;
    const raw = textNode.nodeValue || '';
    const lower = raw.toLowerCase();
    let searchFrom = 0;
    const ranges: Array<[number, number]> = [];

    while (searchFrom <= lower.length - needleLen) {
      const idx = lower.indexOf(needle, searchFrom);
      if (idx < 0) break;
      ranges.push([idx, idx + needleLen]);
      searchFrom = idx + needleLen;
      if (hits.length + ranges.length >= MAX_HITS) break;
    }

    if (ranges.length === 0) continue;

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const [start, end] of ranges) {
      if (start > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, start)));
      }
      const mark = document.createElement('mark');
      mark.className = 'mf-docx-search-hit';
      mark.textContent = raw.slice(start, end);
      frag.appendChild(mark);
      hits.push(mark);
      cursor = end;
    }
    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return hits;
}

function inlineTextToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || '';
  }
  if (!(node instanceof HTMLElement)) return '';

  const tag = node.tagName.toLowerCase();
  if (tag === 'br') return '\n';

  const inner = Array.from(node.childNodes).map(inlineTextToMarkdown).join('');
  if (!inner) return '';

  if (tag === 'a') {
    const href = node.getAttribute('href');
    return href ? `[${inner}](${href})` : inner;
  }
  if (tag === 'strong' || tag === 'b' || /bold|700|800|900/i.test(node.style.fontWeight || '')) {
    const trimmed = inner.trim();
    return trimmed ? `**${trimmed}**` : inner;
  }
  if (tag === 'em' || tag === 'i' || node.style.fontStyle === 'italic') {
    const trimmed = inner.trim();
    return trimmed ? `*${trimmed}*` : inner;
  }
  if (tag === 'code') {
    return `\`${inner}\``;
  }
  return inner;
}

function tableElementToMarkdown(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const matrix = rows.map((tr) =>
    Array.from(tr.children)
      .filter((el): el is HTMLElement => el.tagName === 'TD' || el.tagName === 'TH')
      .map((cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'))
  );
  const colCount = Math.max(1, ...matrix.map((r) => r.length));
  const normalizeRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const header = normalizeRow(matrix[0] || []);
  const sep = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  const body = matrix.slice(1).map(normalizeRow);
  return [header, sep, ...body].join('\n');
}

/**
 * 从已渲染的 .docx DOM 树中提取简洁的 Markdown 副本（只读提取，不改动原 .docx）
 */
export function extractDocxMarkdown(root: HTMLElement, fallbackTitle: string): string {
  const container = root.querySelector('.docx-wrapper') || root;
  const blocks: string[] = [];
  const visited = new Set<HTMLElement>();

  const walkBlock = (el: HTMLElement) => {
    if (visited.has(el)) return;
    const tag = el.tagName.toLowerCase();
    if (tag === 'style' || tag === 'script') return;

    if (/^h([1-6])$/.test(tag)) {
      visited.add(el);
      const level = Number(tag.slice(1));
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push(`${'#'.repeat(level)} ${text}`);
      return;
    }

    if (tag === 'table') {
      visited.add(el);
      const md = tableElementToMarkdown(el as HTMLTableElement);
      if (md) blocks.push(md);
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      visited.add(el);
      const items = Array.from(el.children)
        .filter((li): li is HTMLLIElement => li.tagName.toLowerCase() === 'li')
        .map((li, idx) => {
          const text = Array.from(li.childNodes).map(inlineTextToMarkdown).join('').replace(/\s+/g, ' ').trim();
          return text ? `${tag === 'ol' ? `${idx + 1}.` : '-'} ${text}` : '';
        })
        .filter(Boolean);
      if (items.length > 0) blocks.push(items.join('\n'));
      return;
    }

    if (tag === 'p') {
      visited.add(el);
      const cls = el.className || '';
      const headingMatch = cls.match(/(?:Heading|heading)\s*([1-6])/);
      const text = Array.from(el.childNodes).map(inlineTextToMarkdown).join('').replace(/\n{2,}/g, '\n').trim();
      if (!text) return;
      if (headingMatch) {
        blocks.push(`${'#'.repeat(Number(headingMatch[1]))} ${text}`);
      } else if (/Title/i.test(cls)) {
        blocks.push(`# ${text}`);
      } else {
        blocks.push(text);
      }
      return;
    }

    Array.from(el.children).forEach((child) => {
      if (child instanceof HTMLElement) walkBlock(child);
    });
  };

  Array.from(container.children).forEach((child) => {
    if (child instanceof HTMLElement) walkBlock(child);
  });

  if (blocks.length === 0) {
    const plain = (root.textContent || '').trim();
    return plain ? `# ${fallbackTitle}\n\n${plain}\n` : `# ${fallbackTitle}\n`;
  }
  return `${blocks.join('\n\n')}\n`;
}

function serializeSvgToDataUrl(svgEl: SVGSVGElement): string | null {
  try {
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    if (!clone.getAttribute('xmlns')) {
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    const rect = svgEl.getBoundingClientRect();
    if (!clone.getAttribute('width') && rect.width > 0) {
      clone.setAttribute('width', String(Math.round(rect.width)));
    }
    if (!clone.getAttribute('height') && rect.height > 0) {
      clone.setAttribute('height', String(Math.round(rect.height)));
    }
    const xml = new XMLSerializer().serializeToString(clone);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  } catch {
    return null;
  }
}

/**
 * 扫描已渲染 .docx DOM 中可放大的图片与嵌入式 VML/SVG 图表，并定位当前点击项索引
 */
export function extractPreviewImages(
  root: HTMLElement,
  clickedTarget?: Element | null
): { images: DocxPreviewImageItem[]; activeIndex: number } {
  const candidates = root.querySelectorAll<HTMLElement | SVGSVGElement>('section.docx img, section.docx svg');
  const images: DocxPreviewImageItem[] = [];
  let activeIndex = 0;

  const targetVisualEl = clickedTarget?.closest?.('img, svg') || null;
  const targetOuterSvg = targetVisualEl?.closest?.('svg') || null;

  candidates.forEach((node) => {
    const isDirectTarget = node === targetVisualEl || (targetOuterSvg !== null && node === targetOuterSvg);

    if (node instanceof HTMLImageElement) {
      const src = node.currentSrc || node.getAttribute('src') || '';
      if (!src) return;
      const rect = node.getBoundingClientRect();
      const nw = node.naturalWidth || Math.round(rect.width);
      const nh = node.naturalHeight || Math.round(rect.height);
      const isTinyDecor =
        !isDirectTarget &&
        rect.width > 0 &&
        rect.height > 0 &&
        rect.width < 24 &&
        rect.height < 24 &&
        nw > 0 &&
        nw < 24 &&
        nh < 24;
      if (isTinyDecor) return;

      if (isDirectTarget) activeIndex = images.length;
      images.push({
        src,
        alt: (node.getAttribute('alt') || node.getAttribute('title') || '').trim() || `文档图片 ${images.length + 1}`,
        naturalWidth: nw > 0 ? nw : undefined,
        naturalHeight: nh > 0 ? nh : undefined,
        isSvg: false,
      });
      return;
    }

    if (node instanceof SVGSVGElement) {
      // 跳过嵌套在内的子 svg
      if (node.parentElement?.closest('svg')) return;
      const embeddedImage = node.querySelector('image');
      const embeddedHref =
        embeddedImage?.getAttribute('href') || embeddedImage?.getAttribute('xlink:href') || '';
      const rect = node.getBoundingClientRect();
      const isLargeVector = (rect.width >= 80 && rect.height >= 80) || isDirectTarget;

      if (embeddedHref) {
        if (isDirectTarget) activeIndex = images.length;
        images.push({
          src: embeddedHref,
          alt: `文档图片 ${images.length + 1}`,
          naturalWidth: rect.width > 0 ? Math.round(rect.width) : undefined,
          naturalHeight: rect.height > 0 ? Math.round(rect.height) : undefined,
          isSvg: false,
        });
      } else if (isLargeVector) {
        const svgUrl = serializeSvgToDataUrl(node);
        if (!svgUrl) return;
        if (isDirectTarget) activeIndex = images.length;
        images.push({
          src: svgUrl,
          alt: `矢量图示 ${images.length + 1}`,
          naturalWidth: rect.width > 0 ? Math.round(rect.width) : undefined,
          naturalHeight: rect.height > 0 ? Math.round(rect.height) : undefined,
          isSvg: true,
        });
      }
    }
  });

  return { images, activeIndex };
}
