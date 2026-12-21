/**
 * @file src/__tests__/docxViewer.test.ts
 * @description 独立 Word (.docx) 查看器模块纯函数（魔数校验、旧版 .doc 识别、字数统计、字节格式化）与文件类型分流单元测试
 * @module 自动化测试套件
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  getDocumentBadgeLabel,
  getDocumentKind,
  isDocxFile,
  isJsonFile,
  isPlainTextFile,
  isTextViewerFile,
} from '../utils/fileTypes';
import {
  computeDocxStats,
  detectLegacyDocSignature,
  formatByteSize,
  isSupportedDocxBytes,
} from '../modules/docx-viewer';

describe('DOCX fileTypes routing', () => {
  it('routes .docx and .doc to docx kind while keeping text/json/markdown untouched', () => {
    expect(isDocxFile('报告.docx')).toBe(true);
    expect(isDocxFile('C:\\docs\\SPEC.DOCX')).toBe(true);
    expect(isDocxFile('legacy.doc')).toBe(true);
    expect(isDocxFile('notes.md')).toBe(false);
    expect(isDocxFile('data.json')).toBe(false);

    expect(isTextViewerFile('报告.docx')).toBe(false);
    expect(isPlainTextFile('报告.docx')).toBe(false);
    expect(isJsonFile('报告.docx')).toBe(false);

    expect(getDocumentKind('报告.docx')).toBe('docx');
    expect(getDocumentKind('legacy.doc')).toBe('docx');
    expect(getDocumentBadgeLabel('报告.docx')).toBe('DOCX');
    expect(getDocumentBadgeLabel('legacy.doc')).toBe('DOC');
  });
});

describe('docx-viewer binary & stats helpers', () => {
  it('validates OOXML ZIP magic bytes and detects legacy OLE2 .doc files', async () => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<Types/>');
    const docxBytes = await zip.generateAsync({ type: 'uint8array' });

    expect(isSupportedDocxBytes(docxBytes)).toBe(true);
    expect(detectLegacyDocSignature('report.docx', docxBytes)).toBe(false);

    const oleHeader = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(isSupportedDocxBytes(oleHeader)).toBe(false);
    expect(detectLegacyDocSignature('report.doc')).toBe(true);
    expect(detectLegacyDocSignature('renamed-legacy.docx', oleHeader)).toBe(true);

    const plainBytes = new TextEncoder().encode('# Hello Markdown');
    expect(isSupportedDocxBytes(plainBytes)).toBe(false);
  });

  it('computes CJK + Latin word stats and formats byte sizes accurately', () => {
    const stats = computeDocxStats('MarkForge Word 查看器支持 2026 年预览', 2);
    expect(stats.words).toBe(11); // MarkForge, Word, 2026 + 8 CJK chars
    expect(stats.chars).toBeGreaterThan(15);
    expect(stats.readTime).toBe(1);
    expect(stats.sectionCount).toBe(2);

    expect(computeDocxStats('   ')).toEqual({ words: 0, chars: 0, readTime: 0, sectionCount: 0 });
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(2048)).toBe('2.0 KB');
    expect(formatByteSize(1.5 * 1024 * 1024)).toBe('1.50 MB');
  });
});
