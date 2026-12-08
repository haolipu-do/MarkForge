/**
 * @file src/__tests__/txtViewer.test.ts
 * @description 纯文本文件类型判定（.txt/.log 与 .md 分流）及 UTF-8/BOM/GBK 自动解码单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import path from 'path';
import { getPlainTextBadgeLabel, isMarkdownFile, isPlainTextFile } from '../utils/fileTypes';
import { decodeTextBuffer } from '../../electron/ipc/textEncoding';
import { resolveFilePathFromArgs } from '../../electron/ipc/argvPath';

describe('fileTypes', () => {
  it('routes .txt and .log files to plain-text mode and ignores markdown files', () => {
    expect(isPlainTextFile('notes.txt')).toBe(true);
    expect(isPlainTextFile('C:\\logs\\app.LOG')).toBe(true);
    expect(isPlainTextFile('README.md')).toBe(false);
    expect(isPlainTextFile('guide.markdown')).toBe(false);
    expect(isPlainTextFile('')).toBe(false);
    expect(isPlainTextFile(undefined)).toBe(false);
  });

  it('recognizes .md and .markdown files and provides plain-text badges', () => {
    expect(isMarkdownFile('README.MD')).toBe(true);
    expect(isMarkdownFile('/docs/intro.markdown')).toBe(true);
    expect(isMarkdownFile('notes.txt')).toBe(false);

    expect(getPlainTextBadgeLabel('notes.txt')).toBe('TXT');
    expect(getPlainTextBadgeLabel('server.log')).toBe('LOG');
    expect(getPlainTextBadgeLabel('README.md')).toBeNull();
  });
});

describe('decodeTextBuffer', () => {
  it('decodes UTF-8 and strips UTF-8 BOM', () => {
    const plain = Buffer.from('Hello 纯文本\n# not a heading', 'utf-8');
    expect(decodeTextBuffer(plain)).toEqual({
      content: 'Hello 纯文本\n# not a heading',
      encoding: 'utf-8',
    });

    const withBom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('BOM 文本', 'utf-8')]);
    expect(decodeTextBuffer(withBom)).toEqual({
      content: 'BOM 文本',
      encoding: 'utf-8',
    });
  });

  it('falls back to GBK/GB18030 for legacy Windows Chinese ANSI buffers', () => {
    // "中文" 在 GBK/GB18030 中的字节编码为 D6 D0 CE C4
    const gbkBytes = Buffer.from([0xd6, 0xd0, 0xce, 0xc4]);
    expect(decodeTextBuffer(gbkBytes)).toEqual({
      content: '中文',
      encoding: 'gbk',
    });
  });

  it('respects explicit preferredEncoding overrides', () => {
    const gbkBytes = Buffer.from([0xd6, 0xd0, 0xce, 0xc4]);
    expect(decodeTextBuffer(gbkBytes, 'gbk')).toEqual({
      content: '中文',
      encoding: 'gbk',
    });
  });
});

describe('resolveFilePathFromArgs', () => {
  it('matches standard single quoted file argument with spaces', () => {
    const target = path.resolve('C:\\Users\\demo\\Desktop\\新建 文本文档 (2).txt');
    const found = resolveFilePathFromArgs(['--allow-file-access', target], p => p === target);
    expect(found).toBe(target);
  });

  it('recovers Windows file paths containing spaces split by unquoted shell arguments', () => {
    const target = path.resolve('C:\\Users\\demo\\Desktop\\新建 文本文档 (2).txt');
    const found = resolveFilePathFromArgs(
      ['C:\\Users\\demo\\Desktop\\新建', '文本文档', '(2).txt'],
      p => p === target
    );
    expect(found).toBe(target);
  });

  it('returns null when no argument resolves to an existing file', () => {
    const found = resolveFilePathFromArgs(['--hidden', 'missing.txt'], () => false);
    expect(found).toBeNull();
  });
});
