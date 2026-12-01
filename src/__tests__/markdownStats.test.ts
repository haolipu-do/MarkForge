/**
 * @file src/__tests__/markdownStats.test.ts
 * @description Markdown 中英文字数统计、阅读时长与多级大纲解析单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import { analyzeMarkdownContent } from '../utils/markdownStats';

describe('analyzeMarkdownContent', () => {
  it('counts CJK characters and English words accurately', () => {
    const md = '# 标题 One\n\n你好 world_test hello-world';
    const { stats, headings } = analyzeMarkdownContent(md);

    expect(stats.words).toBe(7);
    expect(stats.chars).toBe(md.length);
    expect(stats.readTime).toBe(1);
    expect(headings).toHaveLength(1);
    expect(headings[0]).toMatchObject({ level: 1, text: '标题 One' });
  });

  it('ignores headings inside fenced code blocks', () => {
    const md = [
      '# 真实标题',
      '```bash',
      '# 这是代码注释，不应进入大纲',
      'echo hello',
      '```',
      '## 二级标题',
    ].join('\n');

    const { headings } = analyzeMarkdownContent(md);
    expect(headings.map(h => h.text)).toEqual(['真实标题', '二级标题']);
    expect(headings.map(h => h.level)).toEqual([1, 2]);
  });
});
