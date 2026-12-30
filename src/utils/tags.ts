/**
 * @file src/utils/tags.ts
 * @description 从 Markdown 正文与 YAML Front Matter 中提取 #标签 与文档元数据属性
 * @module 知识库标签模块
 */

export interface FrontMatterMeta {
  title?: string;
  date?: string;
  status?: string;
  tags: string[];
  raw: Record<string, string>;
}

/**
 * 解析文首 YAML Front Matter（轻量无依赖解析，覆盖常见标量字段与 tags 数组/行内列表）
 */
export function parseFrontMatter(markdown: string): { meta: FrontMatterMeta; bodyStartIndex: number } {
  const meta: FrontMatterMeta = { tags: [], raw: {} };
  if (!markdown || !markdown.startsWith('---')) {
    return { meta, bodyStartIndex: 0 };
  }

  const lines = markdown.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return { meta, bodyStartIndex: 0 };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endIdx = i;
      break;
    }
  }
  if (endIdx < 0) return { meta, bodyStartIndex: 0 };

  let readingTagsList = false;
  for (let i = 1; i < endIdx; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (readingTagsList) {
      const itemMatch = trimmed.match(/^-\s+(.+)$/);
      if (itemMatch) {
        const tag = itemMatch[1].trim().replace(/^['"#]+|['"]+$/g, '');
        if (tag) meta.tags.push(tag);
        continue;
      }
      readingTagsList = false;
    }

    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const val = kv[2].trim();

    if (key === 'tags' || key === 'tag') {
      if (!val) {
        readingTagsList = true;
      } else if (val.startsWith('[') && val.endsWith(']')) {
        val
          .slice(1, -1)
          .split(',')
          .map(s => s.trim().replace(/^['"#]+|['"]+$/g, ''))
          .filter(Boolean)
          .forEach(t => meta.tags.push(t));
      } else {
        val
          .split(/[\s,]+/)
          .map(s => s.trim().replace(/^['"#]+|['"]+$/g, ''))
          .filter(Boolean)
          .forEach(t => meta.tags.push(t));
      }
      continue;
    }

    const cleanVal = val.replace(/^['"]|['"]$/g, '');
    meta.raw[kv[1]] = cleanVal;
    if (key === 'title') meta.title = cleanVal;
    if (key === 'date') meta.date = cleanVal;
    if (key === 'status') meta.status = cleanVal;
  }

  // 精确匹配文首 YAML Front Matter（兼容 LF 与 CRLF 换行）
  const fmMatch = markdown.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  const bodyStartIndex = fmMatch ? fmMatch[0].length : 0;
  return { meta, bodyStartIndex };
}

/**
 * 提取 Markdown 中去重后的所有标签（合并 YAML tags 与正文 #tag，自动忽略代码块与行内代码）
 */
export function extractTagsFromMarkdown(markdown: string): string[] {
  if (!markdown) return [];
  const { meta, bodyStartIndex } = parseFrontMatter(markdown);
  const tagSet = new Set<string>(meta.tags.map(t => t.trim()).filter(Boolean));

  const body = markdown.slice(bodyStartIndex);
  const lines = body.split(/\r?\n/);
  let inCodeFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    // 跳过行内代码
    const stripped = line.replace(/`[^`]*`/g, ' ');
    // 匹配行首或空白后的 #标签（排除标题 "# 标题" 与纯数字/颜色值如 #fff）
    const re = /(?:^|[\s(（，。；、])#([A-Za-z\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5/-]{0,30})/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(stripped)) !== null) {
      const candidate = m[1];
      if (!candidate) continue;
      tagSet.add(candidate);
    }
  }

  return Array.from(tagSet);
}
