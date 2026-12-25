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
  TABLE_MIN_COL_WIDTH_PX,
} from '../../utils/tableColumnResize';

interface HoveredDivider {
  table: HTMLTableElement;
  colIndex: number;
  x: number;
  top: number;
  height: number;
  pointerY: number;
  isRightEdge: boolean;
}

interface DragSession {
  table: HTMLTableElement;
  colIndex: number;
  startX: number;
  tableWidthPx: number;
  containerContentWidth: number;
  baseColWidthsPx: number[];
  basePcts: number[];
  minColPct: number;
  top: number;
  height: number;
  latestPcts: number[] | null;
  latestTotalWidthPx: number | null;
  hadPresetTotalWidthPx: number | null;
  moved: boolean;
  hadPresetCols: boolean;
  colEls: HTMLElement[];
  rafId: number | null;
  pendingClientX: number | null;
  pendingClientY: number | null;
}

function getResetContentBounds(table: HTMLTableElement) {
  const resetEl = table.closest('.vditor-reset') as HTMLElement | null;
  if (!resetEl) return null;
  const style = window.getComputedStyle(resetEl);
  const padLeft = parseFloat(style.paddingLeft) || 0;
  const padRight = parseFloat(style.paddingRight) || 0;
  const rect = resetEl.getBoundingClientRect();
  const contentLeft = rect.left + padLeft;
  const contentRight = rect.right - padRight;
  return {
    contentLeft,
    contentRight,
    contentWidth: Math.max(0, contentRight - contentLeft),
  };
}

function notifyTableLayoutChanged(table: HTMLTableElement) {
  window.dispatchEvent(new CustomEvent('markforge-table-layout-change', { detail: { table } }));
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
  const suppressNextClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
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
      const candidateTables: HTMLTableElement[] = [];
      const hitEl = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      let directTable = hitEl?.closest?.('.vditor-reset table') as HTMLTableElement | null;
      if (!directTable) {
        const leftProbeEl = document.elementFromPoint(clientX - HOVER_HIT_RADIUS_PX, clientY) as HTMLElement | null;
        directTable = leftProbeEl?.closest?.('.vditor-reset table') as HTMLTableElement | null;
      }
      if (directTable && container.contains(directTable)) {
        candidateTables.push(directTable);
      }
      if (prevHovered?.table && prevHovered.table.isConnected && prevHovered.table !== directTable) {
        candidateTables.push(prevHovered.table);
      }

      for (let t = 0; t < candidateTables.length; t++) {
        const table = candidateTables[t];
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

        let bestMatch: { colIndex: number; dividerX: number; dist: number; isRightEdge: boolean } | null = null;
        const contentBounds = getResetContentBounds(table);
        const visibleLeft = contentBounds ? Math.max(clipRect.left, contentBounds.contentLeft) : clipRect.left;
        const visibleRight = contentBounds ? Math.min(clipRect.right, contentBounds.contentRight) : clipRect.right;

        for (let i = 0; i < firstRow.cells.length; i++) {
          const cellRect = firstRow.cells[i].getBoundingClientRect();
          const dividerX = cellRect.right;
          if (dividerX < visibleLeft - 4 || dividerX > visibleRight + 6) continue;
          const dist = Math.abs(clientX - dividerX);
          const isStickySame =
            !overrideRadius && prevHovered?.table === table && prevHovered.colIndex === i;
          const radius = overrideRadius ?? (isStickySame ? STICKY_HIT_RADIUS_PX : HOVER_HIT_RADIUS_PX);

          if (dist <= radius && (!bestMatch || dist < bestMatch.dist)) {
            bestMatch = {
              colIndex: i,
              dividerX,
              dist,
              isRightEdge: i === firstRow.cells.length - 1,
            };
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
            isRightEdge: bestMatch.isRightEdge,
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

    let hoverRafId: number | null = null;
    let pendingHoverX = 0;
    let pendingHoverY = 0;
    const handleMouseMove = (e: MouseEvent) => {
      if (dragSessionRef.current) return;
      pendingHoverX = e.clientX;
      pendingHoverY = e.clientY;
      if (hoverRafId !== null) return;
      hoverRafId = requestAnimationFrame(() => {
        hoverRafId = null;
        if (dragSessionRef.current) return;
        const next = computeDividerAtPoint(pendingHoverX, pendingHoverY);
        updateHoverVisual(next);
      });
    };

    const handleMouseLeave = () => {
      if (!dragSessionRef.current) clearHover();
    };

    const handleScroll = () => {
      if (!dragSessionRef.current) clearHover();
    };

    const applyDragFrame = (clientX: number, clientY?: number) => {
      const session = dragSessionRef.current;
      if (!session) return;

      const dx = clientX - session.startX;
      if (Math.abs(dx) >= 2) {
        session.moved = true;
      }

      const isRightEdgeDrag = session.colIndex === session.colEls.length - 1;
      let nextPcts: number[];
      let labelText: string;

      if (isRightEdgeDrag) {
        const nextWidthsPx = [...session.baseColWidthsPx];
        const minLastW = TABLE_MIN_COL_WIDTH_PX;
        nextWidthsPx[session.colIndex] = Math.max(minLastW, session.baseColWidthsPx[session.colIndex] + dx);
        const rawSum = nextWidthsPx.reduce((a, b) => a + b, 0);
        const minTableW = Math.max(
          session.containerContentWidth,
          session.colEls.length * TABLE_MIN_COL_WIDTH_PX
        );
        const targetTotalW = Math.max(minTableW, Math.round(rawSum));
        const wideTotalW = targetTotalW > session.containerContentWidth + 4 ? targetTotalW : null;
        const effectiveMinPct = Math.min(25, Math.max(2, (TABLE_MIN_COL_WIDTH_PX / targetTotalW) * 100));
        nextPcts = normalizeColumnPercentages(nextWidthsPx, effectiveMinPct);
        session.latestPcts = nextPcts;
        session.latestTotalWidthPx = wideTotalW;

        applyWidthsToTableElement(session.table, nextPcts, wideTotalW);
        notifyTableLayoutChanged(session.table);
        labelText = wideTotalW ? `表格总宽: ${wideTotalW}px (可横向滚动)` : `表格总宽: 自适应 100%`;
      } else {
        const rightBaseW = session.baseColWidthsPx[session.colIndex + 1];
        const leftBaseW = session.baseColWidthsPx[session.colIndex];
        const maxRightShrinkPx = Math.max(0, rightBaseW - TABLE_MIN_COL_WIDTH_PX);

        if (dx > maxRightShrinkPx) {
          // 当右侧邻列已达最低宽度且继续向右拖拽时，保持其余列宽不变、仅加宽当前列并顺势拓宽整表触发横向滚动条
          const nextWidthsPx = [...session.baseColWidthsPx];
          nextWidthsPx[session.colIndex] = leftBaseW + dx;
          nextWidthsPx[session.colIndex + 1] = TABLE_MIN_COL_WIDTH_PX;
          const targetTotalW = Math.round(
            Math.max(session.tableWidthPx, session.containerContentWidth, nextWidthsPx.reduce((a, b) => a + b, 0))
          );
          const wideTotalW = targetTotalW > session.containerContentWidth + 4 ? targetTotalW : null;
          const effectiveMinPct = Math.min(25, Math.max(2, (TABLE_MIN_COL_WIDTH_PX / targetTotalW) * 100));
          nextPcts = normalizeColumnPercentages(nextWidthsPx, effectiveMinPct);
          session.latestPcts = nextPcts;
          session.latestTotalWidthPx = wideTotalW;

          applyWidthsToTableElement(session.table, nextPcts, wideTotalW);
          notifyTableLayoutChanged(session.table);
          labelText = wideTotalW
            ? `列 ${session.colIndex + 1} 加宽 · 总宽 ${targetTotalW}px (可横向滚动)`
            : `列 ${session.colIndex + 1}: ${nextPcts[session.colIndex]}% | 列 ${session.colIndex + 2}: ${nextPcts[session.colIndex + 1]}%`;
        } else {
          const dxPct = (dx / Math.max(1, session.tableWidthPx)) * 100;
          const pairPct = session.basePcts[session.colIndex] + session.basePcts[session.colIndex + 1];
          const minPairMemberPct = Math.min(session.minColPct, Math.max(2, pairPct * 0.45));

          const nextLeftPct =
            Math.round(
              Math.min(
                pairPct - minPairMemberPct,
                Math.max(minPairMemberPct, session.basePcts[session.colIndex] + dxPct)
              ) * 10
            ) / 10;
          const nextRightPct = Math.round((pairPct - nextLeftPct) * 10) / 10;

          nextPcts = [...session.basePcts];
          nextPcts[session.colIndex] = nextLeftPct;
          nextPcts[session.colIndex + 1] = nextRightPct;
          session.latestPcts = nextPcts;
          session.latestTotalWidthPx = session.hadPresetTotalWidthPx ?? (
            session.tableWidthPx > session.containerContentWidth + 4 ? Math.round(session.tableWidthPx) : null
          );

          // 若本次拖拽曾跨过推宽阈值再缩回原总宽，需先恢复原总宽限制
          const baseTotalW = session.latestTotalWidthPx;
          if (session.table.offsetWidth > (baseTotalW ?? session.containerContentWidth) + 4) {
            applyWidthsToTableElement(session.table, nextPcts, baseTotalW);
            notifyTableLayoutChanged(session.table);
          } else if (session.colEls.length === nextPcts.length) {
            session.colEls[session.colIndex].style.width = `${nextLeftPct}%`;
            session.colEls[session.colIndex + 1].style.width = `${nextRightPct}%`;
          } else {
            applyWidthsToTableElement(session.table, nextPcts, baseTotalW);
          }
          labelText = `列 ${session.colIndex + 1}: ${nextPcts[session.colIndex]}% | 列 ${session.colIndex + 2}: ${nextPcts[session.colIndex + 1]}%`;
        }
      }

      const tRect = session.table.getBoundingClientRect();
      const clipRect = getClipBounds();
      const liveTop = clipRect ? Math.max(tRect.top, clipRect.top) : tRect.top;
      const liveBottom = clipRect ? Math.min(tRect.bottom, clipRect.bottom) : tRect.bottom;
      const liveHeight = Math.max(12, liveBottom - liveTop);
      session.top = liveTop;
      session.height = liveHeight;

      const updatedCell = session.table.rows?.[0]?.cells?.[session.colIndex];
      const liveX = updatedCell ? updatedCell.getBoundingClientRect().right : clientX;

      if (guideLineRef.current) {
        guideLineRef.current.style.left = `${liveX - 9}px`;
        guideLineRef.current.style.top = `${liveTop}px`;
        guideLineRef.current.style.height = `${liveHeight}px`;
      }
      if (gripPillRef.current && clientY !== undefined) {
        const clampedRelY = Math.max(14, Math.min(liveHeight - 14, clientY - liveTop));
        gripPillRef.current.style.top = `${clampedRelY - 14}px`;
      }
      if (labelPillRef.current) {
        const clampedX = Math.max(95, Math.min(window.innerWidth - 185, liveX));
        labelPillRef.current.style.left = `${clampedX}px`;
        labelPillRef.current.style.top = `${Math.max(48, liveTop - 32)}px`;
        labelPillRef.current.textContent = labelText;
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
      suppressNextClickRef.current = true;
      if (suppressClickTimerRef.current !== null) {
        clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      try {
        window.getSelection()?.removeAllRanges();
      } catch {}

      const colWidthsPx = Array.from(firstRow.cells).map(cell =>
        Math.max(28, cell.getBoundingClientRect().width)
      );
      const tableWidthPx = colWidthsPx.reduce((acc, w) => acc + w, 0) || 1;
      const contentBounds = getResetContentBounds(table);
      const containerContentWidth = contentBounds?.contentWidth || tableWidthPx;
      const minColPct = Math.min(25, Math.max(2, (TABLE_MIN_COL_WIDTH_PX / tableWidthPx) * 100));
      const initialPcts = normalizeColumnPercentages(colWidthsPx, minColPct);

      const hadPresetCols = table.hasAttribute('data-mf-cols');
      const presetWidthAttr = table.getAttribute('data-mf-table-width');
      const hadPresetTotalWidthPx = presetWidthAttr ? Number.parseInt(presetWidthAttr, 10) || null : null;
      const initialTotalWidthPx =
        tableWidthPx > containerContentWidth + 4 ? Math.round(tableWidthPx) : hadPresetTotalWidthPx;

      // 拖拽起手即锁定当前表格总宽与首行百分比（不收缩宽表，也不插入 <colgroup>）
      applyWidthsToTableElement(table, initialPcts, initialTotalWidthPx);
      notifyTableLayoutChanged(table);
      const colEls = Array.from(firstRow.cells) as HTMLElement[];

      hoveredRef.current = hit;
      setHovered(hit);
      setReadyTableCursor(table);

      dragSessionRef.current = {
        table,
        colIndex,
        startX: e.clientX,
        tableWidthPx,
        containerContentWidth,
        baseColWidthsPx: colWidthsPx,
        basePcts: initialPcts,
        minColPct,
        top,
        height,
        latestPcts: initialPcts,
        latestTotalWidthPx: initialTotalWidthPx,
        hadPresetTotalWidthPx,
        moved: false,
        hadPresetCols,
        colEls,
        rafId: null,
        pendingClientX: null,
        pendingClientY: e.clientY,
      };
      setIsDragging(true);
      document.body.classList.add('mf-col-resizing-active');

      // 同步初始化辅助线与比例标签文本
      requestAnimationFrame(() => {
        if (guideLineRef.current) {
          guideLineRef.current.style.left = `${x - 9}px`;
          guideLineRef.current.style.top = `${top}px`;
          guideLineRef.current.style.height = `${height}px`;
        }
        if (labelPillRef.current) {
          const clampedX = Math.max(95, Math.min(window.innerWidth - 185, x));
          labelPillRef.current.style.left = `${clampedX}px`;
          labelPillRef.current.style.top = `${Math.max(48, top - 32)}px`;
          labelPillRef.current.textContent = hit.isRightEdge
            ? initialTotalWidthPx
              ? `表格总宽: ${initialTotalWidthPx}px (可横向滚动)`
              : `表格总宽: 自适应 100%`
            : `列 ${colIndex + 1}: ${initialPcts[colIndex]}% | 列 ${colIndex + 2}: ${initialPcts[colIndex + 1]}%`;
        }
      });

      const onWindowMouseMove = (moveEv: MouseEvent) => {
        const session = dragSessionRef.current;
        if (!session) return;
        session.pendingClientX = moveEv.clientX;
        session.pendingClientY = moveEv.clientY;
        if (session.rafId !== null) return;
        session.rafId = requestAnimationFrame(() => {
          const s = dragSessionRef.current;
          if (!s) return;
          s.rafId = null;
          if (s.pendingClientX !== null) {
            applyDragFrame(s.pendingClientX, s.pendingClientY ?? undefined);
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
            applyDragFrame(session.pendingClientX, session.pendingClientY ?? undefined);
          }
        }
        dragSessionRef.current = null;
        setIsDragging(false);

        const resetEl = session?.table?.closest?.('.vditor-reset') as HTMLElement | null;
        const savedScrollTop = resetEl ? resetEl.scrollTop : null;

        if (session?.moved && session.latestPcts) {
          persistTableColsToDom(session.table, session.latestPcts, session.latestTotalWidthPx);
          notifyTableLayoutChanged(session.table);
          onCommitRef.current();
        } else if (session && !session.moved && !session.hadPresetCols) {
          // 仅按下未拖动时保持原有表格列宽状态（若原本无自定义列宽则还原）
          applyWidthsToTableElement(session.table, null);
          notifyTableLayoutChanged(session.table);
        }
        if (resetEl && savedScrollTop !== null) {
          resetEl.scrollTop = savedScrollTop;
          requestAnimationFrame(() => {
            if (resetEl && Math.abs(resetEl.scrollTop - savedScrollTop) > 2) {
              resetEl.scrollTop = savedScrollTop;
            }
          });
        }
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
          suppressClickTimerRef.current = null;
        }, 120);
        clearHover();
      };

      window.addEventListener('mousemove', onWindowMouseMove, true);
      window.addEventListener('mouseup', finishDrag, true);
      window.addEventListener('blur', finishDrag, true);
    };

    const handleClickCapture = (e: MouseEvent) => {
      if (!suppressNextClickRef.current) return;
      suppressNextClickRef.current = false;
      if (suppressClickTimerRef.current !== null) {
        clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    const handleDoubleClickCapture = (e: MouseEvent) => {
      const hit = computeDividerAtPoint(e.clientX, e.clientY, CLICK_HIT_RADIUS_PX);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      persistTableColsToDom(hit.table, null);
      notifyTableLayoutChanged(hit.table);
      clearHover();
      onCommitRef.current();
    };

    container.addEventListener('mousemove', handleMouseMove, { passive: true });
    container.addEventListener('mousedown', handleMouseDownCapture, true);
    window.addEventListener('click', handleClickCapture, true);
    container.addEventListener('dblclick', handleDoubleClickCapture, true);
    container.addEventListener('mouseleave', handleMouseLeave);
    container.addEventListener('scroll', handleScroll, true);

    return () => {
      if (hoverRafId !== null) {
        cancelAnimationFrame(hoverRafId);
        hoverRafId = null;
      }
      if (suppressClickTimerRef.current !== null) {
        clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mousedown', handleMouseDownCapture, true);
      window.removeEventListener('click', handleClickCapture, true);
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
              ? 'w-[2px] bg-sky-600 dark:bg-sky-400 dark:shadow-[0_0_8px_rgba(56,189,248,0.85)]'
              : 'w-[2px] bg-sky-600/75 dark:bg-sky-400/80'
          }`}
        >
          <div
            ref={gripPillRef}
            style={{ top: `${initialGripTop}px` }}
            className={`absolute left-1/2 -translate-x-1/2 w-[6px] h-[28px] rounded-full border transition-colors ${
              isDragging
                ? 'bg-sky-600 dark:bg-sky-300 border-white dark:border-white/85 shadow-md dark:shadow-[0_0_8px_rgba(56,189,248,0.9)]'
                : 'bg-sky-600 dark:bg-sky-400 border-white/90 dark:border-sky-200/80 shadow-sm'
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
            top: `${Math.max(48, hovered.top - 32)}px`,
            transform: 'translateX(-50%)',
            zIndex: 99999,
          }}
          className="px-2.5 py-0.5 rounded-md bg-white/95 dark:bg-zinc-900/95 text-sky-700 dark:text-sky-300 border border-slate-300 dark:border-sky-500/40 shadow-lg text-[11px] font-mono font-medium whitespace-nowrap pointer-events-none"
        />
      )}
    </>
  );
};
