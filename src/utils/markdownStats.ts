/**
 * @file src/utils/markdownStats.ts
 * @description 计算 Markdown 文本的中英文字数、字符数、预估阅读时长并解析 H1-H6 标题大纲列表（零大数组分配单趟扫描）
 * @module 文档统计与大纲解析
 */
import { stripMarkdownInlineSyntax } from './linkUtils';

export interface MarkdownStats {
  words: number;
  chars: number;
  readTime: number;
}

export interface MarkdownHeading {
  level: number;
  text: string;
  id: string;
  line?: number;
}

/**
 * 面向 30 万+ 字符超大型 Markdown 文档的单遍扫描零数组分配统计分析器，
 * 避免全局 `.match(/.../g)` 数组分配与 `.split('\n')` 引发的 GC 抖动。
 */
export function analyzeMarkdownContent(text: string): {
  stats: MarkdownStats;
  headings: MarkdownHeading[];
} {
  const len = text.length;
  let cjkCount = 0;
  let enWordCount = 0;
  let inEnToken = false;

  const headings: MarkdownHeading[] = [];
  let lineIdx = 0;
  let lineStart = 0;
  let inCodeFence = false;

  for (let i = 0; i <= len; i++) {
    const code = i < len ? text.charCodeAt(i) : 10; // 将文件结尾 (EOF) 视为换行符 '\n'

    if (code === 10) {
      if (inEnToken) {
        enWordCount++;
        inEnToken = false;
      }

      // 仅当当前行非空且可能为代码块围栏或标题时才进行解析
      if (i > lineStart) {
        // 跳过行首最多 3 个前导空格或制表符
        let p = lineStart;
        while (p < i && (text.charCodeAt(p) === 32 || text.charCodeAt(p) === 9)) p++;
        const firstCh = p < i ? text.charCodeAt(p) : 0;

        if (firstCh === 96 && text.startsWith('```', p)) {
          inCodeFence = !inCodeFence;
        } else if (firstCh === 126 && text.startsWith('~~~', p)) {
          inCodeFence = !inCodeFence;
        } else if (!inCodeFence && firstCh === 35 /* '#' */) {
          let level = 0;
          while (p + level < i && text.charCodeAt(p + level) === 35 && level <= 6) {
            level++;
          }
          if (level >= 1 && level <= 6 && p + level < i && (text.charCodeAt(p + level) === 32 || text.charCodeAt(p + level) === 9)) {
            const rawHeading = text.slice(p + level + 1, i).trim();
            const headingText = stripMarkdownInlineSyntax(rawHeading) || rawHeading;
            if (headingText) {
              headings.push({
                level,
                text: headingText,
                line: lineIdx + 1,
                id: `heading-${lineIdx}-${headingText.toLowerCase().replace(/[^\w\u4e00-\u9fa5]+/g, '-')}`,
              });
            }
          }
        }
      }

      lineIdx++;
      lineStart = i + 1;
      continue;
    }

    if (code >= 0x4e00 && code <= 0x9fa5) {
      cjkCount++;
      if (inEnToken) {
        enWordCount++;
        inEnToken = false;
      }
    } else if (
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code === 95 ||
      code === 45
    ) {
      inEnToken = true;
    } else if (inEnToken) {
      enWordCount++;
      inEnToken = false;
    }
  }

  const words = cjkCount + enWordCount;
  const readTime = Math.ceil(words / 300) || 1;

  return {
    stats: { words, chars: len, readTime },
    headings,
  };
}
