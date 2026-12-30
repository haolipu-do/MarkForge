/**
 * @file src/modules/docx-viewer/types.ts
 * @description 独立 Word (.docx) 只读查看器模块公共类型定义（无宿主框架耦合，可独立抽离复用）
 * @module docx-viewer
 */

import type { ReactNode } from 'react';

export type DocxViewerTheme = 'light' | 'dark';

export type DocxPaperTone = 'paper' | 'eye-care';

export type DocxLayoutMode = 'wide' | 'page';

export interface DocxHeadingItem {
  id: string;
  level: number;
  text: string;
  index: number;
}

export interface DocxDocumentStats {
  words: number;
  chars: number;
  readTime: number;
  sectionCount: number;
}

export interface DocxBinaryPayload {
  data: ArrayBuffer | Uint8Array;
  size?: number;
}

export interface DocxPreviewImageItem {
  src: string;
  alt: string;
  naturalWidth?: number;
  naturalHeight?: number;
  isSvg?: boolean;
}

export interface DocxViewerProps {
  /** 文档文件名（用于标题展示与标题提取兜底） */
  fileName: string;
  /** 文档本地路径（传入 loadBinary 时使用） */
  filePath?: string;
  /** 可选直接注入的二进制字节数据（适合独立接入浏览器上传或内存缓冲） */
  binaryData?: ArrayBuffer | Uint8Array | null;
  /** 可选按路径读取二进制字节数据的适配器回调 */
  loadBinary?: (filePath: string) => Promise<DocxBinaryPayload | ArrayBuffer | Uint8Array | null | undefined>;
  /** 宿主当前昼夜模式 */
  theme?: DocxViewerTheme;
  /** 初始垂直滚动位置 */
  initialScrollTop?: number;
  /** 垂直滚动变化回调 */
  onScrollChange?: (scrollTop: number) => void;
  /** 文档字数与阅读时长统计回调 */
  onStatsChange?: (stats: DocxDocumentStats) => void;
  /** 文档大纲标题列表回调 */
  onHeadingsChange?: (headings: DocxHeadingItem[]) => void;
  /** 可选：将只读预览内容提取为新建 Markdown 文档副本（不修改原 .docx） */
  onExtractMarkdown?: (markdown: string, suggestedTitle: string) => void;
  /** 可选：注入工具栏最右侧的附加操作节点（如宿主禅模式退出按钮） */
  toolbarRightSlot?: ReactNode;
  /** 外部容器附加样式类名 */
  className?: string;
}
