/**
 * @file src/__tests__/phase3.test.ts
 * @description Phase 3 双链（WikiLink）解析、工作区目标匹配、富文本排版主题与知识卡片构建单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import { extractWikiLinks, resolveWikiTarget } from '../utils/wikiLinks';
import {
  PUBLISH_THEMES,
  buildKnowledgeCardBodyHtml,
  getPublishTheme,
} from '../utils/richPublishFormatter';

describe('WikiLink parser and target resolver', () => {
  it('extracts wiki links with aliases and anchors while ignoring code blocks and inline code', () => {
    const markdown = [
      '# Title',
      'Refer to [[架构设计]] and [[docs/开发规范|规范手册]] and [[索引#目录|跳转]].',
      'Inline code `[[不应匹配]]` stays ignored.',
      '```markdown',
      '[[代码块内链接]]',
      '```',
      'Tail [[总结]].',
    ].join('\n');

    const matches = extractWikiLinks(markdown);
    expect(matches.map(m => ({ target: m.target, alias: m.alias, line: m.line }))).toEqual([
      { target: '架构设计', alias: '架构设计', line: 2 },
      { target: 'docs/开发规范', alias: '规范手册', line: 2 },
      { target: '索引', alias: '跳转', line: 2 },
      { target: '总结', alias: '总结', line: 7 },
    ]);
  });

  it('resolves targets by relative path first and basename second', () => {
    const notes = [
      { path: 'D:\\kb\\README.md', name: 'README.md', relPath: 'README.md' },
      { path: 'D:\\kb\\notes\\架构设计.md', name: '架构设计.md', relPath: 'notes/架构设计.md' },
      { path: 'D:\\kb\\archive\\README.md', name: 'README.md', relPath: 'archive/README.md' },
    ];

    expect(resolveWikiTarget('archive/README', notes)?.path).toBe('D:\\kb\\archive\\README.md');
    expect(resolveWikiTarget('./notes/架构设计.md', notes)?.path).toBe('D:\\kb\\notes\\架构设计.md');
    expect(resolveWikiTarget('架构设计', notes)?.path).toBe('D:\\kb\\notes\\架构设计.md');
    expect(resolveWikiTarget('不存在的笔记', notes)).toBeNull();
  });
});

describe('richPublishFormatter helpers', () => {
  it('exposes built-in themes and falls back safely', () => {
    expect(PUBLISH_THEMES.length).toBeGreaterThanOrEqual(4);
    expect(getPublishTheme('wechat-classic').accent).toBe('#07c160');
    expect(getPublishTheme('non-existent' as never).id).toBe(PUBLISH_THEMES[0].id);
  });

  it('builds 3:4 and 1:1 social knowledge card layouts with header/footer metadata', () => {
    const cardHtml = buildKnowledgeCardBodyHtml('<p>核心摘要</p>', {
      themeId: 'geek-sky',
      ratio: '3:4',
      index: 1,
      total: 5,
      author: '测试作者',
      docTitle: 'MarkForge 测试',
    });

    expect(cardHtml).toContain('min-height:720px');
    expect(cardHtml).toContain('02 / 05');
    expect(cardHtml).toContain('测试作者');
    expect(cardHtml).toContain('MarkForge 测试');

    const squareHtml = buildKnowledgeCardBodyHtml('<p>Square</p>', {
      themeId: 'warm-amber',
      ratio: '1:1',
      index: 0,
      total: 1,
      author: 'A',
      docTitle: 'B',
    });
    expect(squareHtml).toContain('min-height:540px');
    expect(squareHtml).toContain('01 / 01');
  });
});
