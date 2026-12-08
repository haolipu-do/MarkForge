/**
 * @file electron/ipc/textEncoding.ts
 * @description 纯文本文件编码探测与解码工具（自动识别 UTF-8 与 Windows GBK/GB18030 中文编码，避免打开老版本 TXT 乱码）
 * @module Electron IPC 通信层
 */

export type TextFileEncoding = 'utf-8' | 'gbk';

/**
 * 将磁盘字节缓冲解码为字符串；未指定编码时优先严格检测 UTF-8（含 BOM），失败后自动回退至 GB18030/GBK
 */
export function decodeTextBuffer(
  buf: Uint8Array,
  preferredEncoding?: TextFileEncoding
): { content: string; encoding: TextFileEncoding } {
  if (preferredEncoding === 'gbk') {
    return {
      content: new TextDecoder('gb18030').decode(buf),
      encoding: 'gbk',
    };
  }

  if (preferredEncoding === 'utf-8') {
    const raw = new TextDecoder('utf-8').decode(buf);
    return {
      content: raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw,
      encoding: 'utf-8',
    };
  }

  // 自动识别 UTF-8 BOM
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    const raw = new TextDecoder('utf-8').decode(buf);
    return {
      content: raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw,
      encoding: 'utf-8',
    };
  }

  try {
    const content = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return { content, encoding: 'utf-8' };
  } catch {
    return {
      content: new TextDecoder('gb18030').decode(buf),
      encoding: 'gbk',
    };
  }
}
