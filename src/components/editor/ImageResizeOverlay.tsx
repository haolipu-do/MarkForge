/**
 * @file src/components/editor/ImageResizeOverlay.tsx
 * @description 正文区图片选中框与自由拖拽缩放控制器，严格裁剪至编辑区可视视口防穿模，支持边角拖拽、快捷百分比预设及大图预览
 * @module 核心编辑器子组件
 */
import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Maximize2, RotateCcw } from 'lucide-react';
import { parseImageSizeFromAlt } from '../../utils/imageResize';

interface ImageResizeOverlayProps {
  targetImg: HTMLImageElement | null;
  editorContainer: HTMLElement | null;
  onCommitSize: (img: HTMLImageElement, nextSize: string | null) => void;
  onPreviewImage: (img: HTMLImageElement) => void;
  onClear: () => void;
}

interface OverlayLayout {
  imgRect: { top: number; left: number; width: number; height: number };
  clipRect: { top: number; left: number; width: number; height: number };
  visible: boolean;
}

const PRESETS = ['25%', '50%', '75%', '100%'] as const;

export const ImageResizeOverlay: React.FC<ImageResizeOverlayProps> = ({
  targetImg,
  editorContainer,
  onCommitSize,
  onPreviewImage,
  onClear,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<OverlayLayout | null>(null);
  const [dragWidthPx, setDragWidthPx] = useState<number | null>(null);
  const isDraggingRef = useRef(false);

  const measure = useCallback(() => {
    if (!targetImg || !targetImg.isConnected || !editorContainer) {
      setLayout(null);
      return;
    }
    const imgRect = targetImg.getBoundingClientRect();
    if (imgRect.width < 8 || imgRect.height < 8) {
      setLayout(null);
      return;
    }
    const scrollRoot =
      (editorContainer.querySelector('.vditor-content') as HTMLElement | null) || editorContainer;
    const rootRect = scrollRoot.getBoundingClientRect();
    const visibleHeight = Math.min(imgRect.bottom, rootRect.bottom) - Math.max(imgRect.top, rootRect.top);
    const visibleWidth = Math.min(imgRect.right, rootRect.right) - Math.max(imgRect.left, rootRect.left);
    const visible = visibleHeight > 16 && visibleWidth > 16;

    setLayout({
      imgRect: {
        top: imgRect.top,
        left: imgRect.left,
        width: imgRect.width,
        height: imgRect.height,
      },
      clipRect: {
        top: rootRect.top,
        left: rootRect.left,
        width: rootRect.width,
        height: rootRect.height,
      },
      visible,
    });
  }, [targetImg, editorContainer]);

  useEffect(() => {
    if (!targetImg || !editorContainer) {
      setLayout(null);
      return;
    }

    measure();

    const ro = new ResizeObserver(() => measure());
    ro.observe(targetImg);
    ro.observe(editorContainer);

    const onScroll = () => measure();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll, { passive: true });

    const onMouseDownOutside = (e: MouseEvent) => {
      if (isDraggingRef.current) return;
      const target = e.target as Node | null;
      if (!target) return;
      if (target === targetImg || overlayRef.current?.contains(target)) return;
      onClear();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClear();
    };

    window.addEventListener('mousedown', onMouseDownOutside, true);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('mousedown', onMouseDownOutside, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [targetImg, editorContainer, measure, onClear]);

  const startResizeDrag = (direction: 'right' | 'left', e: React.MouseEvent) => {
    if (!targetImg || !editorContainer) return;
    e.preventDefault();
    e.stopPropagation();

    isDraggingRef.current = true;
    const startX = e.clientX;
    const startWidth = targetImg.getBoundingClientRect().width;
    const resetEl =
      Array.from(editorContainer.querySelectorAll<HTMLElement>('.vditor-reset')).find(el => el.clientHeight > 0) ||
      editorContainer;
    const maxWidth = Math.max(160, resetEl.clientWidth - 72);
    let latestWidth = Math.round(startWidth);

    setDragWidthPx(latestWidth);

    const onMouseMove = (moveEv: MouseEvent) => {
      const delta = direction === 'right' ? moveEv.clientX - startX : startX - moveEv.clientX;
      latestWidth = Math.round(Math.min(maxWidth, Math.max(64, startWidth + delta)));
      targetImg.style.width = `${latestWidth}px`;
      targetImg.style.height = 'auto';
      targetImg.style.maxHeight = 'none';
      targetImg.dataset.mfSize = `${latestWidth}px`;
      setDragWidthPx(latestWidth);
      measure();
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
      setDragWidthPx(null);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      onCommitSize(targetImg, `${latestWidth}px`);
      requestAnimationFrame(measure);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  if (!targetImg || !layout || !layout.visible) return null;

  const { imgRect, clipRect } = layout;
  const { size: activeSize } = parseImageSizeFromAlt(targetImg.getAttribute('alt') || '');
  const sizeLabel = dragWidthPx !== null ? `${dragWidthPx}px` : activeSize || `${Math.round(imgRect.width)}px (自适应)`;

  // Compute non-clipping pill position strictly inside the editor scroll viewport
  const pillEstimatedWidth = 340;
  const belowSpace = clipRect.top + clipRect.height - (imgRect.top + imgRect.height);
  const aboveSpace = imgRect.top - clipRect.top;
  let pillTop: number;
  if (belowSpace >= 42) {
    pillTop = imgRect.top + imgRect.height + 8;
  } else if (aboveSpace >= 42) {
    pillTop = imgRect.top - 36;
  } else {
    pillTop = Math.min(clipRect.top + clipRect.height - 38, Math.max(clipRect.top + 8, imgRect.top + imgRect.height - 38));
  }
  const pillLeft = Math.max(
    clipRect.left + 8,
    Math.min(clipRect.left + clipRect.width - pillEstimatedWidth - 8, imgRect.left + imgRect.width / 2 - pillEstimatedWidth / 2)
  );

  return (
    <div ref={overlayRef} className="mf-no-print">
      {/* Viewport-Clipped Selection Outline + Inner-Safe Resize Handles (never bleeds over toolbar/header/statusbar) */}
      <div
        style={{
          top: `${clipRect.top}px`,
          left: `${clipRect.left}px`,
          width: `${clipRect.width}px`,
          height: `${clipRect.height}px`,
        }}
        className="fixed overflow-hidden pointer-events-none z-[35]"
      >
        <div
          style={{
            top: `${imgRect.top - clipRect.top}px`,
            left: `${imgRect.left - clipRect.left}px`,
            width: `${imgRect.width}px`,
            height: `${imgRect.height}px`,
          }}
          className="absolute border-2 border-sky-400/95 rounded-md shadow-[0_0_0_1px_rgba(0,0,0,0.25)] pointer-events-none box-border"
        >
          {/* Right Edge Handle */}
          <div
            onMouseDown={(e) => startResizeDrag('right', e)}
            title="左右拖拽调整图片宽度"
            className="pointer-events-auto absolute top-1/2 right-1 -translate-y-1/2 w-2 h-9 rounded-full bg-sky-500 hover:bg-sky-400 border border-white/90 shadow-md cursor-ew-resize transition-transform hover:scale-110"
          />

          {/* Bottom-Right Corner Handle */}
          <div
            onMouseDown={(e) => startResizeDrag('right', e)}
            title="拖拽等比缩放图片大小"
            className="pointer-events-auto absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full bg-sky-500 hover:bg-sky-400 border-2 border-white shadow-md cursor-nwse-resize transition-transform hover:scale-125"
          />

          {/* Bottom-Left Corner Handle */}
          <div
            onMouseDown={(e) => startResizeDrag('left', e)}
            title="拖拽等比缩放图片大小"
            className="pointer-events-auto absolute bottom-1 left-1 w-3.5 h-3.5 rounded-full bg-sky-500 hover:bg-sky-400 border-2 border-white shadow-md cursor-nesw-resize transition-transform hover:scale-125"
          />

          {/* Live Dimension Pill while dragging */}
          {dragWidthPx !== null && (
            <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-zinc-900/90 text-sky-300 font-mono text-[11px] font-semibold border border-sky-500/40 shadow">
              {dragWidthPx} × {Math.round(imgRect.height)} px
            </div>
          )}
        </div>
      </div>

      {/* Floating Quick-Resize Control Pill */}
      <div
        onMouseDown={(e) => e.preventDefault()}
        style={{
          top: `${pillTop}px`,
          left: `${pillLeft}px`,
        }}
        className="pointer-events-auto fixed z-[45] flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 dark:bg-zinc-900/95 text-slate-700 dark:text-zinc-200 border border-slate-300 dark:border-zinc-700 shadow-xl backdrop-blur-md text-[11px] select-none"
      >
        <span className="px-1.5 font-mono text-[10px] text-sky-600 dark:text-sky-400 font-semibold border-r border-slate-200 dark:border-zinc-700 mr-0.5 whitespace-nowrap">
          {sizeLabel}
        </span>

        {PRESETS.map((pct) => {
          const isCurrent = activeSize === pct;
          return (
            <button
              key={pct}
              type="button"
              onClick={() => {
                onCommitSize(targetImg, pct);
                requestAnimationFrame(measure);
              }}
              className={`px-2 py-0.5 rounded-full font-mono text-[10px] transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-sky-500 text-white font-semibold'
                  : 'hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:text-sky-600 dark:hover:text-sky-300'
              }`}
              title={`缩放至内容区宽度的 ${pct}`}
            >
              {pct}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            onCommitSize(targetImg, null);
            requestAnimationFrame(measure);
          }}
          className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:text-amber-600 dark:hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          title="重置为默认自适应尺寸"
        >
          <RotateCcw className="w-3 h-3" />
          <span>重置</span>
        </button>

        <button
          type="button"
          onClick={() => onPreviewImage(targetImg)}
          className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-full hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:text-emerald-600 dark:hover:text-emerald-300 transition-colors cursor-pointer"
          title="大图灯箱预览"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
};
