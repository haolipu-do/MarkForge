/**
 * @file src/modules/docx-viewer/outline.ts
 * @description .docx 多信号大纲识别器：联合解析 OOXML styles.xml/document.xml 大纲级别、DOM 标题标签与常见中英文章节编号
 * @module docx-viewer
 */
import JSZip from 'jszip';
import type { DocxHeadingItem } from './types';

interface XmlHeadingHint {
  normalizedText: string;
  level: number;
}

function normalizeText(text: string): string {
  return (text || '').replace(/\s+/g, ' ').trim();
}

/**
 * 从 .docx ZIP 包中的 word/styles.xml 与 word/document.xml 解析显式大纲级别 (<w:outlineLvl>) 与标题样式映射
 */
export async function extractXmlOutlineHints(bytes: Uint8Array): Promise<XmlHeadingHint[]> {
  try {
    const zip = await JSZip.loadAsync(bytes);
    const stylesXml = await zip.file('word/styles.xml')?.async('string');
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) return [];

    const parser = new DOMParser();
    const styleLevelMap = new Map<string, number>();

    if (stylesXml) {
      const styleDoc = parser.parseFromString(stylesXml, 'application/xml');
      const styles = styleDoc.getElementsByTagNameNS('*', 'style');
      for (let i = 0; i < styles.length; i++) {
        const s = styles[i];
        const styleId = s.getAttribute('w:styleId') || s.getAttribute('styleId');
        if (!styleId) continue;

        let level: number | null = null;
        const outlineEl = s.getElementsByTagNameNS('*', 'outlineLvl')[0];
        if (outlineEl) {
          const val = Number(outlineEl.getAttribute('w:val') || outlineEl.getAttribute('val'));
          if (Number.isFinite(val) && val >= 0 && val <= 8) {
            level = Math.min(6, val + 1);
          }
        }
        if (level === null) {
          const nameEl = s.getElementsByTagNameNS('*', 'name')[0];
          const nameVal = (nameEl?.getAttribute('w:val') || nameEl?.getAttribute('val') || '').trim();
          const m = nameVal.match(/^(?:heading|标题)\s*([1-6])$/i);
          if (m) {
            level = Number(m[1]);
          } else if (/^title$/i.test(nameVal)) {
            level = 1;
          }
        }
        if (level !== null) {
          styleLevelMap.set(styleId, level);
        }
      }
    }

    const doc = parser.parseFromString(docXml, 'application/xml');
    const paragraphs = doc.getElementsByTagNameNS('*', 'p');
    const hints: XmlHeadingHint[] = [];

    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      // 跳过表格单元格内的段落
      let anc: Node | null = p.parentNode;
      let inTableCell = false;
      while (anc) {
        if ((anc as Element).localName === 'tc') {
          inTableCell = true;
          break;
        }
        anc = anc.parentNode;
      }
      if (inTableCell) continue;

      let level: number | null = null;
      const pPr = p.getElementsByTagNameNS('*', 'pPr')[0];
      if (pPr) {
        const directOutline = pPr.getElementsByTagNameNS('*', 'outlineLvl')[0];
        if (directOutline) {
          const val = Number(directOutline.getAttribute('w:val') || directOutline.getAttribute('val'));
          if (Number.isFinite(val) && val >= 0 && val <= 8) {
            level = Math.min(6, val + 1);
          }
        }
        if (level === null) {
          const pStyle = pPr.getElementsByTagNameNS('*', 'pStyle')[0];
          const styleVal = pStyle?.getAttribute('w:val') || pStyle?.getAttribute('val');
          if (styleVal && styleLevelMap.has(styleVal)) {
            level = styleLevelMap.get(styleVal)!;
          }
        }
      }

      if (level !== null) {
        const textNodes = p.getElementsByTagNameNS('*', 't');
        let text = '';
        for (let t = 0; t < textNodes.length; t++) {
          text += textNodes[t].textContent || '';
        }
        const cleaned = normalizeText(text);
        if (cleaned) {
          hints.push({ normalizedText: cleaned, level });
        }
      }
    }

    return hints;
  } catch {
    return [];
  }
}

/**
 * 按常见中英文章节编号或排版显著性识别回退标题级别（适用于无内置 Heading 样式的手工排版 Word 文档）
 */
function inferHeuristicHeadingLevel(el: HTMLElement, text: string, baseFontSizePx: number): number | null {
  if (!text || text.length < 2 || text.length > 68) return null;
  if (el.closest('table, footer, header')) return null;
  // 排除完整句子/描述性正文
  if (/[。！？；.!?;]$/.test(text) && !/^\d+(\.\d+)*\s/.test(text)) return null;

  // 1. 显式多级编号：1.1.1 xxx / 1.1 xxx / 1.1建设背景
  const multiNumMatch = text.match(/^(\d+(?:\.\d+){1,3})(?:\s+|(?=[、.\u4e00-\u9fff]))\S/);
  if (multiNumMatch && !/^\d+\.\d+(?:[%元万亿年月天小时倍个条次]|ms|px|kb|mb|gb)/i.test(text)) {
    const parts = multiNumMatch[1].split('.').length;
    return Math.min(4, parts);
  }

  // 2. 一级中文/数字章节：一、xxx / 1、xxx / 2. xxx / 第一章 xxx
  if (/^(?:第[一二三四五六七八九十百0-9]+[章节篇部分]|[一二三四五六七八九十]+[、.]|\d+、)\s*\S/.test(text)) {
    return 1;
  }
  if (/^\d+\.(?!\d)\s*\S/.test(text) && text.length <= 42) {
    return 1;
  }

  // 3. 大字号 + 加粗独立短行标题（非冒号结尾标签）
  if (!/[：:]$/.test(text) && text.length <= 36) {
    const cs = window.getComputedStyle(el);
    const fontSize = parseFloat(cs.fontSize) || baseFontSizePx;
    const weightNum = parseInt(cs.fontWeight, 10);
    const isBold = cs.fontWeight === 'bold' || (Number.isFinite(weightNum) && weightNum >= 600);
    const firstChildEl = el.querySelector<HTMLElement>('span, strong, b');
    const childStyle = firstChildEl ? window.getComputedStyle(firstChildEl) : null;
    const childFontSize = childStyle ? parseFloat(childStyle.fontSize) || fontSize : fontSize;
    const childWeight = childStyle ? parseInt(childStyle.fontWeight, 10) : weightNum;
    const effectiveSize = Math.max(fontSize, childFontSize);
    const effectiveBold = isBold || childStyle?.fontWeight === 'bold' || (Number.isFinite(childWeight) && childWeight >= 600);

    if (effectiveSize >= baseFontSizePx * 1.32) return 1;
    if (effectiveBold && effectiveSize >= baseFontSizePx * 1.15) return 2;
  }

  return null;
}

/**
 * 综合 XML 大纲级别、DOM 语义标签与章节编号启发式规则，从已渲染 .docx DOM 提取目录树
 */
export function buildDocxOutline(root: HTMLElement, xmlHints: XmlHeadingHint[] = []): DocxHeadingItem[] {
  // 先清除历史标记
  root.querySelectorAll('[data-mf-docx-heading]').forEach((el) => el.removeAttribute('data-mf-docx-heading'));

  const xmlQueue = [...xmlHints];
  const paragraphsAndHeadings = root.querySelectorAll<HTMLElement>('section.docx h1, section.docx h2, section.docx h3, section.docx h4, section.docx h5, section.docx h6, section.docx article p, section.docx > p');

  // 估算文档主体基础字号
  let baseFontSizePx = 14;
  for (let i = 0; i < Math.min(paragraphsAndHeadings.length, 20); i++) {
    const el = paragraphsAndHeadings[i];
    if ((el.textContent || '').trim().length > 25) {
      const sz = parseFloat(window.getComputedStyle(el).fontSize);
      if (Number.isFinite(sz) && sz >= 11 && sz <= 22) {
        baseFontSizePx = sz;
        break;
      }
    }
  }

  const items: DocxHeadingItem[] = [];
  let idx = 0;

  paragraphsAndHeadings.forEach((el) => {
    if (el.closest('header, footer, table')) return;
    const text = normalizeText(el.textContent || '');
    if (!text) return;

    let level: number | null = null;
    const tag = el.tagName.toLowerCase();

    if (/^h([1-6])$/.test(tag)) {
      level = Number(tag.slice(1));
    } else {
      const cls = el.className || '';
      const clsMatch = cls.match(/(?:Heading|heading|bt|标题)[\s_-]*([1-6])/);
      if (clsMatch) {
        level = Number(clsMatch[1]);
      } else if (/Title/i.test(cls)) {
        level = 1;
      }
    }

    // 检查 XML 解析出的 outlineLvl/pStyle 队列匹配
    if (level === null && xmlQueue.length > 0) {
      const hitIdx = xmlQueue.findIndex((h) => h.normalizedText === text);
      if (hitIdx >= 0) {
        level = xmlQueue[hitIdx].level;
        xmlQueue.splice(hitIdx, 1);
      }
    }

    // 回退使用中文/数字章节编号与排版视觉显著性识别
    if (level === null) {
      level = inferHeuristicHeadingLevel(el, text, baseFontSizePx);
    }

    if (level !== null) {
      el.setAttribute('data-mf-docx-heading', String(idx));
      items.push({
        id: `docx-heading-${idx}`,
        level: Math.max(1, Math.min(6, level)),
        text,
        index: idx,
      });
      idx++;
    }
  });

  return items;
}
