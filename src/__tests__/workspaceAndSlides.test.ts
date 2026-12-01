/**
 * @file src/__tests__/workspaceAndSlides.test.ts
 * @description 换行符探测转换、工作区路径映射/懒加载及幻灯片智能分页单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import { detectLineEnding, applyLineEnding } from '../hooks/useTabs';
import { attachChildrenToNode, isSameOrChildPath, remapPathPrefix } from '../hooks/useWorkspace';
import { splitMarkdownSlides } from '../components/SlideViewer';
import type { FileItem } from '../types/electron';

describe('line ending helpers', () => {
  it('detects CRLF vs LF accurately', () => {
    expect(detectLineEnding('a\r\nb')).toBe('CRLF');
    expect(detectLineEnding('a\nb')).toBe('LF');
    expect(detectLineEnding('singleline')).toBe('CRLF');
  });

  it('converts between CRLF and LF without duplicating CR', () => {
    expect(applyLineEnding('a\r\nb\nc', 'LF')).toBe('a\nb\nc');
    expect(applyLineEnding('a\r\nb\nc', 'CRLF')).toBe('a\r\nb\r\nc');
  });
});

describe('workspace path helpers', () => {
  it('matches same or descendant paths case-insensitively', () => {
    expect(isSameOrChildPath('D:\\Notes\\Sub\\doc.md', 'd:\\notes\\sub')).toBe(true);
    expect(isSameOrChildPath('D:\\Notes\\Sub2\\doc.md', 'd:\\notes\\sub')).toBe(false);
    expect(isSameOrChildPath('D:\\Notes\\doc.md', 'D:\\Notes\\doc.md')).toBe(true);
  });

  it('remaps descendant tab paths when parent folder is renamed', () => {
    expect(remapPathPrefix('D:\\Notes\\OldDir\\sub\\a.md', 'D:\\Notes\\OldDir', 'D:\\Notes\\NewDir')).toBe(
      'D:\\Notes\\NewDir\\sub\\a.md'
    );
    expect(remapPathPrefix('D:\\Notes\\a.md', 'D:\\Notes\\a.md', 'D:\\Notes\\b.md')).toBe('D:\\Notes\\b.md');
  });

  it('attaches lazy-loaded children to deep directory nodes', () => {
    const tree: FileItem[] = [
      {
        name: 'level1',
        path: 'D:\\ws\\level1',
        isDirectory: true,
        children: [{ name: 'level2', path: 'D:\\ws\\level1\\level2', isDirectory: true }],
      },
    ];
    const updated = attachChildrenToNode(tree, 'D:\\ws\\level1\\level2', [
      { name: 'deep.md', path: 'D:\\ws\\level1\\level2\\deep.md', isDirectory: false },
    ]);
    expect(updated[0].children?.[0].children).toHaveLength(1);
    expect(updated[0].children?.[0].children?.[0].name).toBe('deep.md');
  });
});

describe('splitMarkdownSlides', () => {
  it('skips leading YAML front matter and --- inside code blocks', () => {
    const md = [
      '---',
      'title: Demo',
      '---',
      '# Slide 1',
      '```markdown',
      '---',
      '```',
      '---',
      '# Slide 2',
    ].join('\n');

    const slides = splitMarkdownSlides(md);
    expect(slides).toHaveLength(2);
    expect(slides[0]).toContain('# Slide 1');
    expect(slides[0]).toContain('```markdown\n---\n```');
    expect(slides[1]).toBe('# Slide 2');
  });
});
