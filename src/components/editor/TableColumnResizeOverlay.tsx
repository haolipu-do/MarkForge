/**
 * @file src/components/editor/TableColumnResizeOverlay.tsx
 * @description 表格列分隔竖线悬停指示与高灵敏度捕获态拖拽调整列宽控制器，支持实时比例预览与双击重置默认列宽
 * @module 核心编辑器子组件
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  applyWidthsToTableElement,
  getTableColumnCount,
  normalizeColumnPercentages,
  persistTableColsToDom,
} from '../../utils/tableColumnResize';

interface HoveredDivider {
  table: HTMLTableElement;
  colIndex: number;
  x: number;
  top: number;
  height: number;
  pointerY: number;
}

interface DragSession {
  table: HTMLTableElement;
  colIndex: number;
  startX: number;
  colWidthsPx: number[];
  top: number;
  height: number;
  latestPcts: number[] | null;
  moved: boolean;
  hadPresetCols: boolean;
  colEls: HTMLElement[];
  rafId: number | null;
  pendingClientX: number | null;
}

interface TableColumnResizeOverlayProps {
  editorRef: React.RefObject<HTMLDivElement>;
  isReady: boolean;
  editorMode: string;
  onCommitTableCols: () => void;
}

const HOVER_HIT_RADIUS_PX = 9;
const STICKY_HIT_RADIUS_PX = 12;
const CLICK_HIT_RADIUS_PX = 10;

/**
 * 监听编辑器内表格列分隔线悬停并提供捕获态高精度左右拖拽调宽与双击重置能力。
 * 视觉指示浮层完全穿透（pointer-events: none），所有交互均在容器捕获阶段处理，避免浮层挂载/移动导致的丢帧与按不住问题。
 */
export const TableColumnResizeOverlay: React.FC<TableColumnResizeOverlayProps> = ({
  editorRef,
  isReady,
  editorMode,
  onCommitTableCols,
}) => {
  const [hovered, setHovered] = useState<HoveredDivider | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const hoveredRef = useRef<HoveredDivider | null>(null);
  const readyTableRef = useRef<HTMLTableElement | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);
  const onCommitRef = useRef(onCommitTableCols);
  onCommitRef.current = onCommitTableCols;

  // 直接通过 DOM Ref 在拖拽期间 60fps+ 刷新辅助竖线与百分比气泡，避免 React 重渲染卡顿
  const guideLineRef = useRef<HTMLDivElement>(null);
  const gripPillRef = useRef<HTMLDivElement>(null);
  const labelPillRef = useRef<HTMLDivElement>(null);

  const setReadyTableCursor = useCallback((table: HTMLTableElement | null) => {
    if (readyTableRef.current && readyTableRef.current !== table) {
      readyTableRef.current.classList.remove('mf-col-resize-ready');
      readyTableRef.current = null;
    }
    if (table && !table.classList.contains('mf-col-resize-ready')) {
      table.classList.add('mf-col-resize-ready');
      readyTableRef.current = table;
    }
  }, []);

  const clearHover = useCallback(() => {
    hoveredRef.current = null;
    setReadyTableCursor(null);
    setHovered(prev => (prev ? null : prev));
  }, [setReadyTableCursor]);

  const getClipBounds = useCallback(() => {
    const container = editorRef.current;
    if (!container) return null;
    const viewport = (container.querySelector('.vditor-content') as HTMLElement | null) || container;
    return viewport.getBoundingClientRect();
  }, [editorRef]);

  /**
   * 计算鼠标坐标命中的表格列分隔线；当已锁定某条列线时采用更宽松的粘滞半径防止 1px 抖动丢失
   */
  const computeDividerAtPoint = useCallback(
    (clientX: number, clientY: number, overrideRadius?: number): HoveredDivider | null => {
      const container = editorRef.current;
      const clipRect = getClipBounds();
      if (!container || !clipRect) return null;

      if (
        clientX < clipRect.left ||
        clientX > clipRect.right ||
        clientY < clipRect.top ||
        clientY > clipRect.bottom
      ) {
        return null;
      }

      const prevHovered = hoveredRef.current;
      const tables = container.querySelectorAll<HTMLTableElement>('.vditor-reset table');

      for (let t = 0; t < tables.length; t++) {
        const table = tables[t];
        const tRect = table.getBoundingClientRect();
        if (tRect.width === 0 || tRect.height === 0) continue;
        if (clientY < tRect.top - 4 || clientY > tRect.bottom + 4) continue;
        if (clientX < tRect.left || clientX > tRect.right) continue;

        const firstRow = table.rows?.[0];
        if (!firstRow || firstRow.cells.length < 2) continue;

        const visibleTop = Math.max(tRect.top, clipRect.top);
        const visibleBottom = Math.min(tRect.bottom, clipRect.bottom);
        const visibleHeight = visibleBottom - visibleTop;
        if (visibleHeight < 12) continue;

        let bestMatch: { colIndex: number; dividerX: number; dist: number } | null = null;
        for (let i = 0; i < firstRow.cells.length - 1; i++) {
          const cellRect = firstRow.cells[i].getBoundingClientRect();
          const dividerX = cellRect.right;
          const dist = Math.abs(clientX - dividerX);
          const isStickySame =
            !overrideRadius && prevHovered?.table === table && prevHovered.colIndex === i;
          const radius = overrideRadius ?? (isStickySame ? STICKY_HIT_RADIUS_PX : HOVER_HIT_RADIUS_PX);

          if (dist <= radius && (!bestMatch || dist < bestMatch.dist)) {
            bestMatch = { colIndex: i, dividerX, dist };
          }
        }

        if (bestMatch) {
          return {
            table,
            colIndex: bestMatch.colIndex,
            x: bestMatch.dividerX,
            top: visibleTop,
            height: visibleHeight,
            pointerY: clientY,
          };
        }
      }
      return null;
    },
    [editorRef, getClipBounds]
  );

  useEffect(() => {
    const container = editorRef.current;
    if (!isReady || !container || editorMode === 'source') {
      clearHover();
      return;
    }

    const updateHoverVisual = (next: HoveredDivider | null) => {
      const prev = hoveredRef.current;
      hoveredRef.current = next;

      if (!next) {
        setReadyTableCursor(null);
        if (prev) setHovered(null);
        return;
      }

      setReadyTableCursor(next.table);

      // 若仍在同一表格同一列线，仅平滑更新小抓手纵向位置而避免触发 React 重渲染
      if (
        prev &&
        prev.table === next.table &&
        prev.colIndex === next.colIndex &&
        Math.abs(prev.x - next.x) < 1 &&
        Math.abs(prev.top - next.top) < 2 &&
        Math.abs(prev.height - next.height) < 2
      ) {
        if (gripPillRef.current) {
          const clampedRelY = Math.max(12, Math.min(next.height - 12, next.pointerY - next.top));
          gripPillRef.current.style.top = `${clampedRelY - 14}px`;
        }
        return;
      }

      setHovered(next);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (dragSessionRef.current) return;
      const next = computeDividerAtPoint(e.clientX, e.clientY);
      updateHoverVisual(next);
    };

    const handleMouseLeave = () => {
      if (!dragSessionRef.current) clearHover();
    };

    const handleScroll = () => {
      if (!dragSessionRef.current) clearHover();
    };

    const applyDragFrame = (clientX: number) => {
      const session = dragSessionRef.current;
      if (!session) return;

      const dx = clientX - session.startX;
      if (Math.abs(dx) >= 2) {
        session.moved = true;
      }

      const widths = [...session.colWidthsPx];
      const totalPx = widths.reduce((a, b) => a + b, 0) || 1;
      const minColPx = Math.max(44, totalPx * 0.05);
      const pairPx = widths[session.colIndex] + widths[session.colIndex + 1];

      const nextLeftPx = Math.min(pairPx - minColPx, Math.max(minColPx, widths[session.colIndex] + dx));
      widths[session.colIndex] = nextLeftPx;
      widths[session.colIndex + 1] = pairPx - nextLeftPx;

      const nextPcts = normalizeColumnPercentages(widths, 5);
      session.latestPcts = nextPcts;

      // 拖拽过程中直接同步写回 <col> 百分比宽度，保持零闪烁实时响应
      if (session.colEls.length === nextPcts.length) {
        for (let i = 0; i < nextPcts.length; i++) {
          session.colEls[i].style.width = `${nextPcts[i]}%`;
        }
      } else {
        applyWidthsToTableElement(session.table, nextPcts);
      }

      const updatedCell = session.table.rows?.[0]?.cells?.[session.colIndex];
      const liveX = updatedCell ? updatedCell.getBoundingClientRect().right : clientX;

      if (guideLineRef.current) {
        guideLineRef.current.style.left = `${liveX - 9}px`;
      }
      if (labelPillRef.current) {
        const clampedX = Math.max(85, Math.min(window.innerWidth - 185, liveX));
        labelPillRef.current.style.left = `${clampedX}px`;
        labelPillRef.current.textContent = `列 ${session.colIndex + 1}: ${nextPcts[session.colIndex]}% | 列 ${session.colIndex + 2}: ${nextPcts[session.colIndex + 1]}%`;
      }
    };

    const handleMouseDownCapture = (e: MouseEvent) => {
      if (e.button !== 0 || dragSessionRef.current) return;

      // 优先以当前指针即时坐标在容器捕获阶段判定命中，不依赖 React 悬停状态是否已提交
      const hit = computeDividerAtPoint(e.clientX, e.clientY, CLICK_HIT_RADIUS_PX);
      if (!hit) return;

      const { table, colIndex, top, height, x } = hit;
      const firstRow = table.rows?.[0];
      if (!firstRow || getTableColumnCount(table) < 2) return;

      e.preventDefault();
      e.stopPropagation();

      const colWidthsPx = Array.from(firstRow.cells).map(cell =>
        Math.max(40, cell.getBoundingClientRect().width)
      );
      const initialPcts = normalizeColumnPercentages(colWidthsPx, 5);

      const hadPresetCols = table.hasAttribute('data-mf-cols');

      // 拖拽起手即确保 <colgroup> 就位并缓存 <col> 节点引用
      applyWidthsToTableElement(table, initialPcts);
      const colgroup = table.querySelector(':scope > colgroup');
      const colEls = colgroup ? (Array.from(colgroup.children) as HTMLElement[]) : [];

      hoveredRef.current = hit;
      setHovered(hit);
      setReadyTableCursor(table);

      dragSessionRef.current = {
        table,
        colIndex,
        startX: e.clientX,
        colWidthsPx,
        top,
        height,
        latestPcts: initialPcts,
        moved: false,
        hadPresetCols,
        colEls,
        rafId: null,
        pendingClientX: null,
      };
      setIsDragging(true);
      document.body.classList.add('mf-col-resizing-active');

      // 同步初始化辅助线与比例标签文本
      requestAnimationFrame(() => {
        if (guideLineRef.current) {
          guideLineRef.current.style.left = `${x - 9}px`;
        }
        if (labelPillRef.current) {
          const clampedX = Math.max(85, Math.min(window.innerWidth - 185, x));
          labelPillRef.current.style.left = `${clampedX}px`;
          labelPillRef.current.textContent = `列 ${colIndex + 1}: ${initialPcts[colIndex]}% | 列 ${colIndex + 2}: ${initialPcts[colIndex + 1]}%`;
        }
      });

      const onWindowMouseMove = (moveEv: MouseEvent) => {
        const session = dragSessionRef.current;
        if (!session) return;
        session.pendingClientX = moveEv.clientX;
        if (session.rafId !== null) return;
        session.rafId = requestAnimationFrame(() => {
          const s = dragSessionRef.current;
          if (!s) return;
          s.rafId = null;
          if (s.pendingClientX !== null) {
            applyDragFrame(s.pendingClientX);
          }
        });
      };

      const finishDrag = () => {
        window.removeEventListener('mousemove', onWindowMouseMove, true);
        window.removeEventListener('mouseup', finishDrag, true);
        window.removeEventListener('blur', finishDrag, true);
        document.body.classList.remove('mf-col-resizing-active');

        const session = dragSessionRef.current;
        if (session?.rafId !== null && session?.rafId !== undefined) {
          cancelAnimationFrame(session.rafId);
          session.rafId = null;
          if (session.pendingClientX !== null) {
            applyDragFrame(session.pendingClientX);
          }
        }
        dragSessionRef.current = null;
        setIsDragging(false);

        if (session?.moved && session.latestPcts) {
          persistTableColsToDom(session.table, session.latestPcts);
          onCommitRef.current();
        } else if (session && !session.moved && !session.hadPresetCols) {
          // 仅按下未拖动时保持原有表格列宽状态（若原本无自定义列宽则还原）
          applyWidthsToTableElement(session.table, null);
        }
        clearHover();
      };

      window.addEventListener('mousemove', onWindowMouseMove, true);
      window.addEventListener('mouseup', finishDrag, true);
      window.addEventListener('blur', finishDrag, true);
    };

    const handleDoubleClickCapture = (e: MouseEvent) => {
      const hit = computeDividerAtPoint(e.clientX, e.clientY, CLICK_HIT_RADIUS_PX);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      persistTableColsToDom(hit.table, null);
      clearHover();
      onCommitRef.current();
    };

    container.addEventListener('mousemove', handleMouseMove, { passive: true });
    container.addEventListener('mousedown', handleMouseDownCapture, true);
    container.addEventListener('dblclick', handleDoubleClickCapture, true);
    container.addEventListener('mouseleave', handleMouseLeave);
    container.addEventListener('scroll', handleScroll, true);

    return () => {
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mousedown', handleMouseDownCapture, true);
      container.removeEventListener('dblclick', handleDoubleClickCapture, true);
      container.removeEventListener('mouseleave', handleMouseLeave);
      container.removeEventListener('scroll', handleScroll, true);
      document.body.classList.remove('mf-col-resizing-active');
      clearHover();
    };
  }, [editorRef, isReady, editorMode, computeDividerAtPoint, clearHover, setReadyTableCursor]);

  if (!hovered) return null;

  const initialGripTop = Math.max(12, Math.min(hovered.height - 12, hovered.pointerY - hovered.top)) - 14;

  return (
    <>
      {/* 视觉竖线与拖拽手柄提示层（pointer-events-none，不阻断也不抢夺底层容器捕获事件） */}
      <div
        ref={guideLineRef}
        style={{
          position: 'fixed',
          left: `${hovered.x - 9}px`,
          top: `${hovered.top}px`,
          width: '18px',
          height: `${hovered.height}px`,
          zIndex: 44,
        }}
        className="pointer-events-none flex justify-center"
      >
        <div
          className={`relative h-full transition-colors ${
            isDragging
              ? 'w-[2.5px] bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]'
              : 'w-[2px] bg-sky-400/80'
          }`}
        >
          <div
            ref={gripPillRef}
            style={{ top: `${initialGripTop}px` }}
            className={`absolute left-1/2 -translate-x-1/2 w-[6px] h-[28px] rounded-full border transition-colors ${
              isDragging
                ? 'bg-sky-300 border-white/80 shadow-[0_0_8px_rgba(56,189,248,0.95)]'
                : 'bg-sky-400 border-sky-200/80 shadow-sm'
            }`}
          />
        </div>
      </div>

      {isDragging && (
        <div
          ref={labelPillRef}
          style={{
            position: 'fixed',
            left: `${Math.max(85, Math.min(window.innerWidth - 185, hovered.x))}px`,
            top: `${Math.max(48, hovered.top - 30)}px`,
            transform: 'translateX(-50%)',
            zIndex: 60,
          }}
          className="px-2.5 py-0.5 rounded-md bg-zinc-900/95 text-sky-300 border border-sky-500/40 shadow-lg text-[11px] font-mono whitespace-nowrap pointer-events-none"
        />
      )}
    </>
  );
};
