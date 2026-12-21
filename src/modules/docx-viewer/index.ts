/**
 * @file src/modules/docx-viewer/index.ts
 * @description 独立 Word (.docx) 查看器模块唯一出口，方便后续整目录抽离至独立包或其他项目
 * @module docx-viewer
 */

export { DocxViewer } from './DocxViewer';
export { DocxImageLightbox } from './DocxImageLightbox';
export { extractXmlOutlineHints, buildDocxOutline } from './outline';
export {
  isSupportedDocxBytes,
  detectLegacyDocSignature,
  normalizeBinaryData,
  formatByteSize,
  computeDocxStats,
  extractDocxOutline,
  extractDocxMarkdown,
  extractPreviewImages,
  highlightDocxSearchMatches,
  clearDocxSearchHighlights,
} from './utils';
export type {
  DocxViewerProps,
  DocxViewerTheme,
  DocxPaperTone,
  DocxLayoutMode,
  DocxHeadingItem,
  DocxDocumentStats,
  DocxBinaryPayload,
  DocxPreviewImageItem,
} from './types';
