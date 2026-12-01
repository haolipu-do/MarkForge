/**
 * @file src/components/ImagePreviewModal.tsx
 * @description 工作区图片资源预览弹窗，防止图片文件以 UTF-8 文本形式打开乱码并提供定位入口
 * @module 模态弹窗模块
 */
import React from 'react';
import { Image as ImageIcon, FolderOpen } from 'lucide-react';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';

interface ImagePreviewModalProps {
  imagePath: string | null;
  onClose: () => void;
}

function toPreviewUrl(filePath: string): string {
  if (/^(https?:|data:|file:|mf-asset:)/i.test(filePath)) {
    return filePath;
  }
  const normalized = filePath.replace(/\\/g, '/');
  return /^[a-zA-Z]:\//.test(normalized)
    ? `file:///${encodeURI(normalized)}`
    : `file://${encodeURI(normalized)}`;
}

function getLocalRevealPath(filePath: string): string | null {
  if (filePath.startsWith('mf-asset://')) {
    try {
      return new URL(filePath).searchParams.get('path');
    } catch {
      return null;
    }
  }
  if (/^(https?:|data:)/i.test(filePath)) return null;
  return filePath;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({ imagePath, onClose }) => {
  if (!imagePath) return null;

  const revealPath = getLocalRevealPath(imagePath);
  const fileName = (revealPath || imagePath).split(/[/\\]/).pop() || '图片预览';

  return (
    <Modal isOpen={!!imagePath} onClose={onClose} title={fileName} maxWidthClass="max-w-3xl" className="rounded-xl">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)]">
        <div className="flex items-center gap-2 min-w-0">
          <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold text-[var(--text-heading)] truncate">{fileName}</span>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="p-6 flex items-center justify-center bg-[var(--bg-canvas)] max-h-[70vh] overflow-auto">
        <img
          src={toPreviewUrl(imagePath)}
          alt={fileName}
          className="max-w-full max-h-[60vh] object-contain rounded-lg border border-[var(--border-subtle)] shadow-md"
        />
      </div>

      <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--status-bar-bg)] flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]">
        <span className="truncate font-mono" title={revealPath || imagePath}>{revealPath || imagePath}</span>
        {revealPath && (
          <button
            type="button"
            onClick={() => window.electronAPI?.showItemInFolder(revealPath)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[var(--bg-hover)] hover:text-sky-400 text-[var(--text-primary)] shrink-0 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>在资源管理器中显示</span>
          </button>
        )}
      </div>
    </Modal>
  );
};
