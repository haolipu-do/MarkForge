/**
 * @file src/utils/fileTypes.ts
 * @description 识别文档文件类型（Markdown .md/.markdown、纯文本 .txt/.log、.json 与只读 Word .docx），供编辑/只读视图分流与界面徽标展示
 * @module 文档类型判定模块
 */

export const PLAIN_TEXT_EXT_RE = /\.(txt|log)$/i;
export const JSON_EXT_RE = /\.json$/i;
export const MARKDOWN_EXT_RE = /\.(md|markdown)$/i;
export const DOCX_EXT_RE = /\.docx$/i;
export const WORD_DOC_EXT_RE = /\.docx?$/i;

export type DocumentKind = 'markdown' | 'txt' | 'json' | 'docx';

/**
 * 判断文件名称或路径是否属于纯文本文档（.txt / .log）
 */
export function isPlainTextFile(fileNameOrPath?: string | null): boolean {
  if (!fileNameOrPath) return false;
  return PLAIN_TEXT_EXT_RE.test(fileNameOrPath.trim());
}

/**
 * 判断文件名称或路径是否属于 JSON 文档（.json）
 */
export function isJsonFile(fileNameOrPath?: string | null): boolean {
  if (!fileNameOrPath) return false;
  return JSON_EXT_RE.test(fileNameOrPath.trim());
}

/**
 * 判断文件名称或路径是否属于 Word 查看器承载文档（.docx，含对旧版 .doc 友好提示分流）
 */
export function isDocxFile(fileNameOrPath?: string | null): boolean {
  if (!fileNameOrPath) return false;
  return WORD_DOC_EXT_RE.test(fileNameOrPath.trim());
}

/**
 * 判断文件是否由轻量文本/代码查看器（TxtViewer）承载而非 Vditor Markdown 编辑器
 */
export function isTextViewerFile(fileNameOrPath?: string | null): boolean {
  return isPlainTextFile(fileNameOrPath) || isJsonFile(fileNameOrPath);
}

/**
 * 判断文件名称或路径是否属于 Markdown 文档（.md / .markdown）
 */
export function isMarkdownFile(fileNameOrPath?: string | null): boolean {
  if (!fileNameOrPath) return false;
  return MARKDOWN_EXT_RE.test(fileNameOrPath.trim());
}

/**
 * 获取文档类别（'docx' | 'json' | 'txt' | 'markdown'）
 */
export function getDocumentKind(fileNameOrPath?: string | null): DocumentKind {
  if (isDocxFile(fileNameOrPath)) return 'docx';
  if (isJsonFile(fileNameOrPath)) return 'json';
  if (isPlainTextFile(fileNameOrPath)) return 'txt';
  return 'markdown';
}

/**
 * 获取纯文本文件扩展名显示徽标（TXT 或 LOG），非纯文本返回 null
 */
export function getPlainTextBadgeLabel(fileNameOrPath?: string | null): 'TXT' | 'LOG' | null {
  if (!fileNameOrPath) return null;
  const lower = fileNameOrPath.trim().toLowerCase();
  if (lower.endsWith('.log')) return 'LOG';
  if (lower.endsWith('.txt')) return 'TXT';
  return null;
}

/**
 * 获取非 Markdown 文档扩展名显示徽标（TXT / LOG / JSON / DOCX / DOC），Markdown 返回 null
 */
export function getDocumentBadgeLabel(fileNameOrPath?: string | null): 'TXT' | 'LOG' | 'JSON' | 'DOCX' | 'DOC' | null {
  if (isDocxFile(fileNameOrPath)) {
    return /\.doc$/i.test((fileNameOrPath || '').trim()) ? 'DOC' : 'DOCX';
  }
  if (isJsonFile(fileNameOrPath)) return 'JSON';
  return getPlainTextBadgeLabel(fileNameOrPath);
}
