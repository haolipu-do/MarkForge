/**
 * @file src/utils/searchRegex.ts
 * @description 查找与替换共用的正则表达式构建器，支持区分大小写、正则模式与全字匹配，并拦截非法正则
 * @module 查找与替换模块
 */

export interface SearchMatchOptions {
  caseSensitive?: boolean;
  useRegex?: boolean;
  wholeWord?: boolean;
}

export interface BuiltSearchRegex {
  regex: RegExp | null;
  error: string | null;
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 构建带全局标志 `g` 的安全搜索正则，返回编译错误文案而非抛出异常
 */
export function buildSearchRegex(query: string, options: SearchMatchOptions = {}): BuiltSearchRegex {
  if (!query) return { regex: null, error: null };
  const flags = options.caseSensitive ? 'g' : 'gi';
  const core = options.useRegex ? query : escapeRegExp(query);
  const pattern = options.wholeWord ? `\\b(?:${core})\\b` : core;

  try {
    const regex = new RegExp(pattern, flags);
    return { regex, error: null };
  } catch (err: any) {
    return { regex: null, error: err?.message || '正则表达式语法错误' };
  }
}

/**
 * 在文本中查找所有匹配区间（防止零宽正则死循环）
 */
export function findRegexRanges(text: string, regex: RegExp, maxMatches = 5000): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    const len = m[0].length;
    if (len > 0) {
      out.push({ start, end: start + len });
      if (out.length >= maxMatches) break;
    } else {
      re.lastIndex = start + 1;
      if (re.lastIndex > text.length) break;
    }
  }
  return out;
}
