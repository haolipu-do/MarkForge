/**
 * @file src/utils/wikiLinks.ts
 * @description 解析 Markdown 中的 `[[WikiLink]]` / `[[笔记|别名]]` 双链引用并匹配工作区目标文档
 * @module 双链与知识图谱模块
 */

export interface WikiLinkMatch {
  raw: string;
  target: string;
  alias: string;
  line: number;
  snippet: string;
}

export interface WikiNoteTarget {
  path: string;
  name: string;
  relPath: string;
}

const WIKI_LINK_RE = /\[\[([^[\]|#\n]+?)(?:#[^[\]|\n]*)?(?:\|([^[\]\n]+?))?\]\]/g;

/**
 * 从 Markdown 中提取 `[[WikiLink]]` 双链引用，并自动忽略围栏代码块和行内代码片段。
 */
export function extractWikiLinks(markdown: string): WikiLinkMatch[] {
  if (!markdown) return [];
  const lines = markdown.split(/\r?\n/);
  const results: WikiLinkMatch[] = [];
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const lineStr = lines[i];
    const trimmed = lineStr.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;

    // 匹配前先剔除本行中的行内代码片段
    const cleanLine = lineStr.replace(/`[^`]*`/g, ' ');
    WIKI_LINK_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = WIKI_LINK_RE.exec(cleanLine)) !== null) {
      const target = match[1].trim();
      if (!target) continue;
      const alias = (match[2] || target).trim();
      results.push({
        raw: match[0],
        target,
        alias,
        line: i + 1,
        snippet: lineStr.trim().slice(0, 140),
      });
    }
  }

  return results;
}

/**
 * 将双链目标字符串（如 `架构设计` 或 `docs/架构设计.md`）解析匹配为工作区中的对应笔记。
 */
export function resolveWikiTarget<T extends WikiNoteTarget>(target: string, notes: T[]): T | null {
  const clean = target.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  if (!clean) return null;
  const cleanNoExt = clean.replace(/\.(md|markdown)$/i, '');

  // 1. 优先精确匹配相对路径（兼容带或不带 .md 后缀）
  for (const n of notes) {
    const rel = n.relPath.replace(/\\/g, '/').toLowerCase();
    const relNoExt = rel.replace(/\.(md|markdown)$/i, '');
    if (rel === clean || relNoExt === cleanNoExt) return n;
  }

  // 2. 其次匹配文件名（兼容带或不带 .md 后缀）
  for (const n of notes) {
    const base = n.name.toLowerCase();
    const baseNoExt = base.replace(/\.(md|markdown)$/i, '');
    if (base === clean || baseNoExt === cleanNoExt) return n;
  }

  return null;
}
