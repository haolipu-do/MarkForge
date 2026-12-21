/**
 * @file src/modules/docx-viewer/DocxImageLightbox.tsx
 * @description 独立 Word (.docx) 图片弹出预览层：支持滚轮/按钮缩放、1:1 与适应屏幕、拖拽平移、旋转、多图切换与复制/保存（零宿主耦合）
 * @module docx-viewer
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Maximize2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DocxPreviewImageItem } from './types';

interface DocxImageLightboxProps {
  images: DocxPreviewImageItem[];
  initialIndex: number;
  onClose: () => void;
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 4.0;
const SCALE_STEP = 0.25;

async function imageUrlToPngBlob(src: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width || 800;
      const h = img.naturalHeight || img.height || 600;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG blob'));
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Failed to load image for copy'));
    img.src = src;
  });
}

export const DocxImageLightbox: React.FC<DocxImageLightboxProps> = ({
  images,
  initialIndex,
  onClose,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1))
  );
  const [fitMode, setFitMode] = useState<boolean>(true);
  const [scale, setScale] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const dragOriginRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const didDragRef = useRef<boolean>(false);

  const currentImage = images[currentIndex] || null;
  const total = images.length;

  // 切换图片时重置缩放、位置与旋转
  const resetView = useCallback(() => {
    setFitMode(true);
    setScale(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    setNaturalSize(null);
  }, []);

  useEffect(() => {
    setCurrentIndex(Math.min(Math.max(0, initialIndex), Math.max(0, images.length - 1)));
    resetView();
  }, [initialIndex, images.length, resetView]);

  const computeFitScale = useCallback(() => {
    const stage = stageRef.current;
    const nw = naturalSize?.width || currentImage?.naturalWidth || imgRef.current?.naturalWidth || 0;
    const nh = naturalSize?.height || currentImage?.naturalHeight || imgRef.current?.naturalHeight || 0;
    if (!stage || !nw || !nh) return 1;
    const availW = Math.max(200, stage.clientWidth - 96);
    const availH = Math.max(200, stage.clientHeight - 72);
    const swapped = rotation % 180 !== 0;
    const targetW = swapped ? nh : nw;
    const targetH = swapped ? nw : nh;
    return Math.min(1, availW / targetW, availH / targetH);
  }, [currentImage?.naturalHeight, currentImage?.naturalWidth, naturalSize, rotation]);

  const applyZoom = useCallback(
    (nextScale: number) => {
      const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(nextScale * 100) / 100));
      setFitMode(false);
      setScale(clamped);
    },
    []
  );

  const handleZoomBy = useCallback(
    (delta: number) => {
      const base = fitMode ? computeFitScale() : scale;
      applyZoom(base + delta);
    },
    [applyZoom, computeFitScale, fitMode, scale]
  );

  const handleSetOneToOne = useCallback(() => {
    setFitMode(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const handleSetFitScreen = useCallback(() => {
    setFitMode(true);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const stepImage = useCallback(
    (delta: number) => {
      if (total <= 1) return;
      setCurrentIndex((prev) => (prev + delta + total) % total);
      resetView();
    },
    [resetView, total]
  );

  // 键盘导航与 Esc 关闭（捕获阶段拦截，避免与背景查找栏冲突）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        stepImage(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        stepImage(1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomBy(SCALE_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomBy(-SCALE_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        handleSetFitScreen();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleSetFitScreen, handleZoomBy, onClose, stepImage]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? SCALE_STEP * 0.6 : -SCALE_STEP * 0.6;
      handleZoomBy(delta);
    },
    [handleZoomBy]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('button')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      didDragRef.current = false;
      dragOriginRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        baseX: offset.x,
        baseY: offset.y,
      };
    },
    [offset.x, offset.y]
  );

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      didDragRef.current = true;
    }
    setOffset({
      x: origin.baseX + dx,
      y: origin.baseY + dy,
    });
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    dragOriginRef.current = null;
    setIsDragging(false);
  }, []);

  const handleDoubleClick = useCallback(() => {
    if (fitMode) {
      setFitMode(false);
      setScale(1.5);
    } else {
      handleSetFitScreen();
    }
  }, [fitMode, handleSetFitScreen]);

  const handleCopyImage = useCallback(async () => {
    if (!currentImage?.src) return;
    try {
      const pngBlob = await imageUrlToPngBlob(currentImage.src);
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }
    } catch (err) {
      console.error('Copy docx image failed:', err);
    }
  }, [currentImage?.src]);

  const handleDownloadImage = useCallback(() => {
    if (!currentImage?.src) return;
    const ext = currentImage.isSvg
      ? 'svg'
      : currentImage.src.startsWith('data:image/jpeg')
        ? 'jpg'
        : currentImage.src.startsWith('data:image/webp')
          ? 'webp'
          : 'png';
    const rawName = (currentImage.alt || `word-image-${currentIndex + 1}`).replace(/[\\/:*?"<>|]/g, '_');
    const fileName = rawName.toLowerCase().endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`;

    const a = document.createElement('a');
    a.href = currentImage.src;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [currentImage, currentIndex]);

  if (!currentImage) return null;

  const effectivePercent = fitMode ? Math.round(computeFitScale() * 100) : Math.round(scale * 100);
  const displayWidth = naturalSize?.width || currentImage.naturalWidth || 0;
  const displayHeight = naturalSize?.height || currentImage.naturalHeight || 0;

  return (
    <div
      data-testid="docx-image-lightbox"
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/88 backdrop-blur-md text-zinc-100 select-none animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* 顶部控制栏 */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/10 bg-slate-950/80 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 text-xs">
          <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 font-mono text-[11px] shrink-0">
            {currentIndex + 1} / {total}
          </span>
          <span className="font-medium truncate max-w-[260px]" title={currentImage.alt}>
            {currentImage.alt || `文档图片 ${currentIndex + 1}`}
          </span>
          {displayWidth > 0 && displayHeight > 0 && (
            <span className="text-[11px] font-mono text-zinc-400 shrink-0">
              {displayWidth} × {displayHeight} px
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap text-xs">
          <button
            type="button"
            onClick={() => handleZoomBy(-SCALE_STEP)}
            disabled={!fitMode && scale <= MIN_SCALE}
            className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-35 text-zinc-200 cursor-pointer transition-colors"
            title="缩小 (-)"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="min-w-[48px] text-center font-mono text-[11px] text-zinc-200">
            {effectivePercent}%
          </span>
          <button
            type="button"
            onClick={() => handleZoomBy(SCALE_STEP)}
            disabled={!fitMode && scale >= MAX_SCALE}
            className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-35 text-zinc-200 cursor-pointer transition-colors"
            title="放大 (+)"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSetOneToOne}
            className={`px-2 py-1 rounded-lg font-mono text-[11px] cursor-pointer transition-colors ${
              !fitMode && scale === 1
                ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                : 'hover:bg-white/10 text-zinc-200'
            }`}
            title="1:1 原始像素尺寸"
          >
            1:1
          </button>
          <button
            type="button"
            onClick={handleSetFitScreen}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg cursor-pointer transition-colors ${
              fitMode
                ? 'bg-blue-500/25 text-blue-200 border border-blue-400/40'
                : 'hover:bg-white/10 text-zinc-200'
            }`}
            title="适应屏幕显示 (0)"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">适应屏幕</span>
          </button>
          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-200 cursor-pointer transition-colors"
            title="顺时针旋转 90°"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-white/15 mx-1" />

          <button
            type="button"
            onClick={handleCopyImage}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 text-zinc-200 cursor-pointer transition-colors"
            title="复制图片到剪贴板"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? '已复制' : '复制'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadImage}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-white/10 text-zinc-200 cursor-pointer transition-colors"
            title="下载/另存图片"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">保存</span>
          </button>

          <div className="h-4 w-px bg-white/15 mx-1" />

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-rose-500/25 hover:text-rose-200 text-zinc-300 cursor-pointer transition-colors"
            title="关闭预览 (ESC)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 中央画布区（支持滚轮缩放与按住拖拽） */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-8"
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onClick={(e) => {
          if (didDragRef.current) {
            didDragRef.current = false;
            return;
          }
          if (e.target === e.currentTarget && offset.x === 0 && offset.y === 0) {
            onClose();
          }
        }}
      >
        {total > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stepImage(-1);
            }}
            className="absolute left-4 z-20 p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-800 border border-white/15 text-white shadow-xl cursor-pointer transition-transform hover:scale-105"
            title="上一张 (←)"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          className="mf-docx-lightbox-checker rounded-lg shadow-2xl border border-white/15 overflow-hidden transition-transform duration-75"
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${fitMode ? 1 : scale}) rotate(${rotation}deg)`,
            transformOrigin: 'center center',
            maxWidth: fitMode ? 'calc(100vw - 120px)' : 'none',
            maxHeight: fitMode ? 'calc(100vh - 140px)' : 'none',
          }}
        >
          <img
            ref={imgRef}
            src={currentImage.src}
            alt={currentImage.alt || `文档图片 ${currentIndex + 1}`}
            draggable={false}
            onLoad={(e) => {
              const el = e.currentTarget;
              if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                setNaturalSize({ width: el.naturalWidth, height: el.naturalHeight });
              }
            }}
            style={
              fitMode
                ? {
                    maxWidth: 'calc(100vw - 120px)',
                    maxHeight: 'calc(100vh - 140px)',
                    width: 'auto',
                    height: 'auto',
                    display: 'block',
                  }
                : {
                    maxWidth: 'none',
                    maxHeight: 'none',
                    width: naturalSize?.width ? `${naturalSize.width}px` : 'auto',
                    height: naturalSize?.height ? `${naturalSize.height}px` : 'auto',
                    display: 'block',
                  }
            }
          />
        </div>

        {total > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stepImage(1);
            }}
            className="absolute right-4 z-20 p-2.5 rounded-full bg-slate-900/75 hover:bg-slate-800 border border-white/15 text-white shadow-xl cursor-pointer transition-transform hover:scale-105"
            title="下一张 (→)"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* 底部提示条 */}
      <div className="px-4 py-1.5 border-t border-white/10 bg-slate-950/75 text-[11px] text-zinc-400 flex items-center justify-center gap-4 shrink-0">
        <span>滚轮缩放 ({Math.round(MIN_SCALE * 100)}% ~ {Math.round(MAX_SCALE * 100)}%)</span>
        <span>•</span>
        <span>按住左键拖拽移动</span>
        <span>•</span>
        <span>双击切换缩放</span>
        {total > 1 && (
          <>
            <span>•</span>
            <span>← / → 切换上下张</span>
          </>
        )}
        <span>•</span>
        <span>ESC 关闭</span>
      </div>
    </div>
  );
};
