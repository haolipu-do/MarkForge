/**
 * @file src/__tests__/jsonViewer.test.ts
 * @description JSON 文件类型识别、自动美化格式化、压缩、语法错误行列定位与词法高亮 Tokenizer 单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import {
  getDocumentBadgeLabel,
  getDocumentKind,
  isJsonFile,
  isPlainTextFile,
  isTextViewerFile,
} from '../utils/fileTypes';
import {
  MAX_AUTO_FORMAT_CHARS,
  minifyJson,
  parseAndFormatJson,
  tokenizeJsonLine,
  tokenizeJsonLines,
} from '../utils/jsonHighlight';

describe('JSON fileTypes routing', () => {
  it('identifies .json files separately from plain text and markdown', () => {
    expect(isJsonFile('package.json')).toBe(true);
    expect(isJsonFile('C:\\config\\SETTINGS.JSON')).toBe(true);
    expect(isJsonFile('notes.txt')).toBe(false);
    expect(isJsonFile('README.md')).toBe(false);

    expect(isPlainTextFile('package.json')).toBe(false);
    expect(isTextViewerFile('package.json')).toBe(true);
    expect(isTextViewerFile('notes.txt')).toBe(true);
    expect(isTextViewerFile('README.md')).toBe(false);

    expect(getDocumentKind('data.json')).toBe('json');
    expect(getDocumentKind('notes.log')).toBe('txt');
    expect(getDocumentKind('doc.md')).toBe('markdown');

    expect(getDocumentBadgeLabel('data.json')).toBe('JSON');
    expect(getDocumentBadgeLabel('notes.txt')).toBe('TXT');
    expect(getDocumentBadgeLabel('README.md')).toBeNull();
  });
});

describe('parseAndFormatJson & minifyJson', () => {
  it('formats minified JSON with 2-space indentation and detects whether formatting changed', () => {
    const raw = '{"name":"MarkForge","version":1,"ok":true,"tags":["md","json"],"extra":null}';
    const res = parseAndFormatJson(raw);

    expect(res.isValid).toBe(true);
    expect(res.wasFormatted).toBe(true);
    expect(res.formatted).toBe(
      JSON.stringify(JSON.parse(raw), null, 2)
    );

    const alreadyPretty = parseAndFormatJson(res.formatted);
    expect(alreadyPretty.isValid).toBe(true);
    expect(alreadyPretty.wasFormatted).toBe(false);
  });

  it('keeps invalid JSON safe and extracts error location when available', () => {
    const broken = '{\n  "a": 1,\n  "b": \n}';
    const res = parseAndFormatJson(broken);

    expect(res.isValid).toBe(false);
    expect(res.wasFormatted).toBe(false);
    expect(res.formatted).toBe(broken);
    expect(res.errorMessage).toBeTruthy();
    expect(res.errorLine).toBeGreaterThanOrEqual(1);
  });

  it('skips auto-formatting when input exceeds MAX_AUTO_FORMAT_CHARS unless forced', () => {
    const huge = `{"k":"${'a'.repeat(MAX_AUTO_FORMAT_CHARS + 10)}"}`;
    const skipped = parseAndFormatJson(huge);
    expect(skipped.isValid).toBe(true);
    expect(skipped.skippedAutoFormat).toBe(true);
    expect(skipped.wasFormatted).toBe(false);
    expect(skipped.formatted).toBe(huge);

    const forced = parseAndFormatJson(huge, { force: true });
    expect(forced.isValid).toBe(true);
    expect(forced.skippedAutoFormat).toBeUndefined();
    expect(forced.wasFormatted).toBe(true);
  });

  it('minifies valid JSON back to single line', () => {
    const pretty = '{\n  "a": 1,\n  "b": [true, null]\n}';
    const res = minifyJson(pretty);
    expect(res.isValid).toBe(true);
    expect(res.minified).toBe('{"a":1,"b":[true,null]}');
  });
});

describe('tokenizeJsonLine', () => {
  it('tokenizes keys, strings, numbers, booleans, null and punctuation losslessly', () => {
    const lines = [
      '  "title": "hello \\"world\\"",',
      '  "count": -12.5e3,',
      '  "enabled": true,',
      '  "disabled": false,',
      '  "empty": null',
    ];

    for (const line of lines) {
      const tokens = tokenizeJsonLine(line);
      expect(tokens.map(t => t.text).join('')).toBe(line);
    }

    expect(tokenizeJsonLine('  "title": "hello \\"world\\"",', 1)).toEqual([
      { type: 'whitespace', text: '  ' },
      { type: 'key', text: '"title"', depth: 1 },
      { type: 'punctuation', text: ':' },
      { type: 'whitespace', text: ' ' },
      { type: 'string', text: '"hello \\"world\\""' },
      { type: 'punctuation', text: ',' },
    ]);

    expect(tokenizeJsonLine('  "count": -12.5e3,', 2)).toEqual([
      { type: 'whitespace', text: '  ' },
      { type: 'key', text: '"count"', depth: 2 },
      { type: 'punctuation', text: ':' },
      { type: 'whitespace', text: ' ' },
      { type: 'number', text: '-12.5e3' },
      { type: 'punctuation', text: ',' },
    ]);

    expect(tokenizeJsonLine('  "enabled": true,')).toContainEqual({ type: 'boolean', text: 'true' });
    expect(tokenizeJsonLine('  "empty": null')).toContainEqual({ type: 'null', text: 'null' });
  });

  it('tracks matching rainbow bracket depths and key nesting levels across multiple lines', () => {
    const lines = [
      '{',
      '  "scripts": {',
      '    "dev": "vite",',
      '    "arr": [',
      '      1',
      '    ]',
      '  }',
      '}',
    ];
    const tokenized = tokenizeJsonLines(lines);

    // 根对象 { 与 } 同为 depth 0
    expect(tokenized[0]).toEqual([{ type: 'bracket', text: '{', depth: 0 }]);
    expect(tokenized[7]).toEqual([{ type: 'bracket', text: '}', depth: 0 }]);

    // "scripts" 为第 1 层键名，其开括号 { 与第 6 行 } 同为 depth 1
    expect(tokenized[1]).toContainEqual({ type: 'key', text: '"scripts"', depth: 1 });
    expect(tokenized[1]).toContainEqual({ type: 'bracket', text: '{', depth: 1 });
    expect(tokenized[6]).toContainEqual({ type: 'bracket', text: '}', depth: 1 });

    // "dev" / "arr" 为第 2 层键名，[ 与 ] 同为 depth 2
    expect(tokenized[2]).toContainEqual({ type: 'key', text: '"dev"', depth: 2 });
    expect(tokenized[3]).toContainEqual({ type: 'key', text: '"arr"', depth: 2 });
    expect(tokenized[3]).toContainEqual({ type: 'bracket', text: '[', depth: 2 });
    expect(tokenized[5]).toContainEqual({ type: 'bracket', text: ']', depth: 2 });
  });
});
