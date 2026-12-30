/**
 * @file src/__tests__/efficiencyEnhancements.test.ts
 * @description 单元测试：编辑器排版缩放偏好、斜杠指令过滤、正则搜索构建、模板插值与标签解析
 */
import { describe, it, expect } from 'vitest';
import { clampZoomPercent, ZOOM_MIN, ZOOM_MAX } from '../utils/editorPrefs';
import { filterSlashItems, SLASH_ITEMS } from '../components/editor/SlashInsertMenu';
import { buildSearchRegex, findRegexRanges } from '../utils/searchRegex';
import { renderTemplateContent, buildDailyNoteInfo } from '../utils/noteTemplates';
import { parseFrontMatter, extractTagsFromMarkdown } from '../utils/tags';

describe('editorPrefs', () => {
  it('clamps zoom percentage within allowed bounds', () => {
    expect(clampZoomPercent(50)).toBe(ZOOM_MIN);
    expect(clampZoomPercent(250)).toBe(ZOOM_MAX);
    expect(clampZoomPercent(123.6)).toBe(124);
    expect(clampZoomPercent(Number.NaN)).toBe(100);
  });
});

describe('SlashInsertMenu filterSlashItems', () => {
  it('returns all items when query is empty', () => {
    expect(filterSlashItems('').length).toBe(SLASH_ITEMS.length);
  });

  it('filters by English keyword and Chinese label', () => {
    expect(filterSlashItems('mermaid').some(i => i.id === 'mermaid')).toBe(true);
    expect(filterSlashItems('待办').some(i => i.id === 'task-list')).toBe(true);
    expect(filterSlashItems('date').some(i => i.id === 'date')).toBe(true);
  });

  it('returns empty array when no command matches', () => {
    expect(filterSlashItems('zzzz_nonexistent_cmd')).toEqual([]);
  });
});

describe('searchRegex', () => {
  it('supports literal, wholeWord, caseSensitive, and regex modes', () => {
    const lit = buildSearchRegex('foo.bar', { useRegex: false });
    expect(lit.error).toBeNull();
    expect(findRegexRanges('foo.bar fooXbar', lit.regex!)).toEqual([{ start: 0, end: 7 }]);

    const whole = buildSearchRegex('cat', { wholeWord: true });
    expect(findRegexRanges('cat scatter catalog cat', whole.regex!)).toEqual([
      { start: 0, end: 3 },
      { start: 20, end: 23 },
    ]);

    const bad = buildSearchRegex('[unclosed', { useRegex: true });
    expect(bad.regex).toBeNull();
    expect(bad.error).toBeTruthy();
  });

  it('prevents infinite loops on zero-width regex matches', () => {
    const zw = buildSearchRegex('^', { useRegex: true });
    expect(zw.error).toBeNull();
    expect(findRegexRanges('abc', zw.regex!)).toEqual([]);
  });
});

describe('noteTemplates', () => {
  it('interpolates title, date, time, datetime, and weekday variables', () => {
    const fixed = new Date(2026, 11, 30, 9, 5); // 2026-12-30 09:05 星期三
    const out = renderTemplateContent('# {{title}} | {{date}} | {{time}} | {{weekday}}', '周报', fixed);
    expect(out).toBe('# 周报 | 2026-12-30 | 09:05 | 星期三');
  });

  it('builds valid daily note info', () => {
    const fixed = new Date(2026, 11, 30, 10, 0);
    const info = buildDailyNoteInfo(fixed);
    expect(info.dirName).toBe('Journal');
    expect(info.fileName).toBe('2026-12-30.md');
    expect(info.content).toContain('2026-12-30');
  });
});

describe('tags & front matter', () => {
  it('extracts YAML tags and inline #tags while ignoring headings and code blocks', () => {
    const md = [
      '---',
      'title: "测试文档"',
      'date: 2026-12-30',
      'tags:',
      '  - 前端',
      '  - Electron',
      '---',
      '',
      '# 这是标题不是标签',
      '正文包含 #效率工具 和 #React/Hooks',
      '```js',
      '// #代码里忽略',
      '```',
      '行内 `#忽略` 也跳过',
    ].join('\n');

    const { meta } = parseFrontMatter(md);
    expect(meta.title).toBe('测试文档');
    expect(meta.date).toBe('2026-12-30');

    const tags = extractTagsFromMarkdown(md);
    expect(tags).toEqual(expect.arrayContaining(['前端', 'Electron', '效率工具', 'React/Hooks']));
    expect(tags).not.toContain('代码里忽略');
    expect(tags).not.toContain('忽略');
    expect(tags).not.toContain('这是标题不是标签');
  });

  it('handles CRLF front matter line endings accurately', () => {
    const crlfMd = '---\r\ntitle: "Win"\r\ntags:\r\n  - win\r\n---\r\n\r\n# 标题\r\n正文 #crlfTag\r\n';
    const { meta, bodyStartIndex } = parseFrontMatter(crlfMd);
    expect(meta.title).toBe('Win');
    expect(crlfMd.slice(bodyStartIndex).trimStart().startsWith('# 标题')).toBe(true);
    expect(extractTagsFromMarkdown(crlfMd)).toEqual(expect.arrayContaining(['win', 'crlfTag']));
  });
});
