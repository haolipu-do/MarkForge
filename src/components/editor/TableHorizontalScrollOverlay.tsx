/**
 * @file src/components/editor/TableHorizontalScrollOverlay.tsx
 * @description 为超出编辑区宽度的 Markdown 表格在表格底部（长表自动吸底）渲染可拖拽横向滚动条，不包裹破坏 Lute 序列化的 DOM 结构
 * @module 核心编辑器子组件
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { computeTableHorizontalScrollMetrics } from '../../utils/tableColumnResize';

interface TableScrollBarItem {
  id: number;
  table: HTMLTableElement;
  left: number;
  top: number;
  trackWidth: number;
  maxScrollX: number;
  scrollX: number;
  thumbWidthPx: number;
  thumbLeftPx: number;
  isSticky: boolean;
}

interface ThumbDragSession {
  table: HTMLTableElement;
  barId: number;
  startX: number;
  startScrollX: number;
  maxScrollX: number;
  trackWidth: number;
  thumbWidthPx: number;
  contentWidth: number;
}

interface TableHorizontalScrollOverlayProps {
  editorRef: React.RefObject<HTMLDivElement>;
  isReady: boolean;
  isActive?: boolean;
  editorMode: string;
}

function getResetContentBox(resetEl: HTMLElement) {
  const style = window.getComputedStyle(resetEl);
  const padLeft = parseFloat(style.paddingLeft) || 0;
  const padRight = parseFloat(style.paddingRight) || 0;
  const rect = resetEl.getBoundingClientRect();
  const contentLeft = rect.left + padLeft;
  const contentRight = rect.right - padRight;
  const contentWidth = Math.max(0, contentRight - contentLeft);
  return { rect, contentLeft, contentRight, contentWidth };
}

function applyTableHorizontalTransform(table: HTMLTableElement, scrollX: number, maxScrollX: number) {
  if (maxScrollX <= 0) {
    if (table.style.transform) table.style.transform = '';
    if (table.style.clipPath) table.style.clipPath = '';
    return;
  }
  const nextTransform = scrollX > 0 ? `translateX(-${scrollX}px)` : '';
  const clipRight = Math.max(0, maxScrollX - scrollX);
  const nextClip = `inset(-6px ${clipRight}px -6px ${scrollX}px)`;
  if (table.style.transform !== nextTransform) {
    table.style.transform = nextTransform;
  }
  if (table.style.clipPath !== nextClip) {
    table.style.clipPath = nextClip;
  }
}

export const TableHorizontalScrollOverlay: React.FC<TableHorizontalScrollOverlayProps> = ({
  editorRef,
  isReady,
  isActive = true,
  editorMode,
}) => {
  const [bars, setBars] = useState<TableScrollBarItem[]>([]);
  const [draggingBarId, setDraggingBarId] = useState<number | null>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const scrollMapRef = useRef<WeakMap<HTMLTableElement, number>>(new WeakMap());
  const tableIdMapRef = useRef<WeakMap<HTMLTableElement, number>>(new WeakMap());
  const nextIdRef = useRef(1);
  const dragSessionRef = useRef<ThumbDragSession | null>(null);
  const thumbRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const syncTimerRef = useRef<number | null>(null);
  const visibleTablesRef = useRef<Set<HTMLTableElement>>(new Set());

  const getTableId = (table: HTMLTableElement) => {
    let id = tableIdMapRef.current.get(table);
    if (!id) {
      id = nextIdRef.current++;
      tableIdMapRef.current.set(table, id);
    }
    return id;
  };

  const syncBars = useCallback(() => {
    const container = editorRef.current;
    if (!container || !isReady || !isActiveRef.current || editorMode === 'source') {
      setBars((prev) => (prev.length > 0 ? [] : prev));
      return;
    }

    const editorRect = container.getBoundingClientRect();
    const visibleTables = visibleTablesRef.current;
    if (visibleTables.size === 0) {
      setBars((prev) => (prev.length > 0 ? [] : prev));
      return;
    }

    const resetBoxCache = new Map<HTMLElement, ReturnType<typeof getResetContentBox>>();
    const nextBars: TableScrollBarItem[] = [];

    for (const table of visibleTables) {
      if (!table.isConnected) {
        visibleTables.delete(table);
        continue;
      }
      const resetEl = table.closest('.vditor-reset') as HTMLElement | null;
      if (!resetEl || resetEl.clientHeight <= 0 || resetEl.clientWidth <= 0) continue;

      let box = resetBoxCache.get(resetEl);
      if (!box) {
        box = getResetContentBox(resetEl);
        resetBoxCache.set(resetEl, box);
      }
      const { rect: viewRect, contentLeft, contentWidth } = box;
      if (contentWidth <= 40) continue;

      const tRect = table.getBoundingClientRect();
      if (tRect.bottom <= viewRect.top - 120 || tRect.top >= viewRect.bottom + 120) {
        continue;
      }

      const tableWidth = table.offsetWidth;
      const storedScrollX = scrollMapRef.current.get(table) || 0;
      const baseMetrics = computeTableHorizontalScrollMetrics(tableWidth, contentWidth, storedScrollX);

      if (baseMetrics.maxScrollX <= 2) {
        scrollMapRef.current.delete(table);
        applyTableHorizontalTransform(table, 0, 0);
        continue;
      }

      scrollMapRef.current.set(table, baseMetrics.scrollX);
      applyTableHorizontalTransform(table, baseMetrics.scrollX, baseMetrics.maxScrollX);

      if (tRect.bottom <= viewRect.top + 36 || tRect.top >= viewRect.bottom - 20) {
        continue;
      }

      const isSticky = tRect.bottom > viewRect.bottom - 18;
      const top = isSticky
        ? Math.max(tRect.top + 20, viewRect.bottom - 16)
        : tRect.bottom + 3;

      // 吸底且位于右下角“快捷排版”按钮同高度时，给右侧按钮留出避让间距
      const overlapsSlashPill =
        isSticky &&
        top > editorRect.bottom - 52 &&
        contentLeft + contentWidth > editorRect.right - 135;
      const trackWidth = Math.max(120, overlapsSlashPill ? contentWidth - 116 : contentWidth);
      const thumbWidthPx = Math.max(
        36,
        Math.min(trackWidth, (contentWidth / tableWidth) * trackWidth)
      );
      const availableTrack = Math.max(1, trackWidth - thumbWidthPx);
      const thumbLeftPx = (baseMetrics.scrollX / baseMetrics.maxScrollX) * availableTrack;

      nextBars.push({
        id: getTableId(table),
        table,
        left: contentLeft,
        top,
        trackWidth,
        maxScrollX: baseMetrics.maxScrollX,
        scrollX: baseMetrics.scrollX,
        thumbWidthPx,
        thumbLeftPx,
        isSticky,
      });
    }

    setBars((prev) => {
      if (
        prev.length === nextBars.length &&
        prev.every((p, idx) => {
          const n = nextBars[idx];
          return (
            p.id === n.id &&
            Math.abs(p.left - n.left) < 0.5 &&
            Math.abs(p.top - n.top) < 0.5 &&
            Math.abs(p.trackWidth - n.trackWidth) < 0.5 &&
            Math.abs(p.scrollX - n.scrollX) < 0.5 &&
            Math.abs(p.maxScrollX - n.maxScrollX) < 0.5 &&
            p.isSticky === n.isSticky
          );
        })
      ) {
        return prev;
      }
      return nextBars;
    });
  }, [editorRef, isReady, editorMode]);

  const scheduleSync = useCallback(() => {
    if (syncTimerRef.current !== null) return;
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      syncBars();
    }, 16);
  }, [syncBars]);

  useEffect(() => {
    const container = editorRef.current;
    if (!isReady || !container || editorMode === 'source') {
      setBars([]);
      return;
    }

    syncBars();

    const handleScroll = () => {
      if (!dragSessionRef.current) {
        scheduleSync();
      }
    };

    const handleResize = () => scheduleSync();

    const handleWheel = (e: WheelEvent) => {
      if (document.body.classList.contains('mf-col-resizing-active')) return;
      const target = e.target as HTMLElement | null;
      const table = target?.closest?.('.vditor-reset table') as HTMLTableElement | null;
      if (!table || !container.contains(table)) return;

      const delta = Math.abs(e.deltaX) > 0 ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (delta === 0) return;

      const resetEl = table.closest('.vditor-reset') as HTMLElement | null;
      if (!resetEl) return;
      const { contentWidth } = getResetContentBox(resetEl);
      const maxScrollX = Math.max(0, Math.round(table.offsetWidth - contentWidth));
      if (maxScrollX <= 2) return;

      e.preventDefault();
      const prev = scrollMapRef.current.get(table) || 0;
      const next = Math.min(maxScrollX, Math.max(0, prev + delta));
      scrollMapRef.current.set(table, next);
      applyTableHorizontalTransform(table, next, maxScrollX);
      scheduleSync();
    };

    const handleSelectionOrKey = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const node = sel.getRangeAt(0).startContainer;
      const el = node.nodeType === 3 ? node.parentElement : (node as HTMLElement | null);
      const cell = el?.closest?.('td, th') as HTMLElement | null;
      const table = cell?.closest?.('.vditor-reset table') as HTMLTableElement | null;
      if (!cell || !table || !container.contains(table)) return;

      const resetEl = table.closest('.vditor-reset') as HTMLElement | null;
      if (!resetEl) return;
      const { contentLeft, contentRight, contentWidth } = getResetContentBox(resetEl);
      const maxScrollX = Math.max(0, Math.round(table.offsetWidth - contentWidth));
      if (maxScrollX <= 2) return;

      const cRect = cell.getBoundingClientRect();
      const prev = scrollMapRef.current.get(table) || 0;
      let next = prev;
      if (cRect.right > contentRight + 2) {
        next = Math.min(maxScrollX, prev + (cRect.right - contentRight + 20));
      } else if (cRect.left < contentLeft - 2) {
        next = Math.max(0, prev - (contentLeft - cRect.left + 20));
      }
      if (next !== prev) {
        scrollMapRef.current.set(table, next);
        applyTableHorizontalTransform(table, next, maxScrollX);
        scheduleSync();
      }
    };

    const observedTables = new WeakSet<HTMLTableElement>();
    const io = new IntersectionObserver(
      (ioEntries) => {
        for (const entry of ioEntries) {
          const tbl = entry.target as HTMLTableElement;
          if (entry.isIntersecting) {
            visibleTablesRef.current.add(tbl);
          } else {
            visibleTablesRef.current.delete(tbl);
          }
        }
        scheduleSync();
      },
      { root: container, rootMargin: '200px 0px' }
    );

    const registerTables = (root: ParentNode) => {
      root.querySelectorAll<HTMLTableElement>('.vditor-reset table').forEach((tbl) => {
        if (!observedTables.has(tbl)) {
          observedTables.add(tbl);
          io.observe(tbl);
        }
      });
    };

    registerTables(container);

    const ro = new ResizeObserver(() => scheduleSync());
    ro.observe(container);

    const mo = new MutationObserver((mutations) => {
      let needsSync = false;
      for (const m of mutations) {
        if (
          m.target instanceof HTMLElement &&
          m.target.tagName === 'TABLE' &&
          m.type === 'attributes' &&
          m.attributeName === 'style'
        ) {
          continue;
        }
        if (m.addedNodes.length > 0) {
          m.addedNodes.forEach((node) => {
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            const el = node as HTMLElement;
            if (el.tagName === 'TABLE' && el.closest('.vditor-reset')) {
              const tbl = el as HTMLTableElement;
              if (!observedTables.has(tbl)) {
                observedTables.add(tbl);
                io.observe(tbl);
              }
              needsSync = true;
            } else if (el.classList?.contains('vditor-reset') || el.querySelector?.('table')) {
              registerTables(el);
              needsSync = true;
            }
          });
        } else if (m.type === 'attributes') {
          needsSync = true;
        } else if (m.target instanceof HTMLElement && m.target.closest('table')) {
          needsSync = true;
        }
      }
      if (needsSync) scheduleSync();
    });
    mo.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['data-mf-cols', 'data-mf-table-width'],
    });

    const handleTableLayoutChange = () => {
      syncBars();
    };

    container.addEventListener('scroll', handleScroll, true);
    container.addEventListener('wheel', handleWheel, { passive: false });
    document.addEventListener('selectionchange', handleSelectionOrKey);
    window.addEventListener('resize', handleResize);
    window.addEventListener('markforge-table-layout-change', handleTableLayoutChange);

    return () => {
      if (syncTimerRef.current !== null) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      io.disconnect();
      visibleTablesRef.current.clear();
      ro.disconnect();
      mo.disconnect();
      container.removeEventListener('scroll', handleScroll, true);
      container.removeEventListener('wheel', handleWheel);
      document.removeEventListener('selectionchange', handleSelectionOrKey);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('markforge-table-layout-change', handleTableLayoutChange);
    };
  }, [editorRef, isReady, editorMode, syncBars, scheduleSync]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      const dx = e.clientX - session.startX;
      const movable = Math.max(1, session.trackWidth - session.thumbWidthPx);
      const nextScrollX = Math.min(
        session.maxScrollX,
        Math.max(0, session.startScrollX + (dx / movable) * session.maxScrollX)
      );
      scrollMapRef.current.set(session.table, nextScrollX);
      applyTableHorizontalTransform(session.table, nextScrollX, session.maxScrollX);

      const thumbEl = thumbRefs.current.get(session.barId);
      if (thumbEl) {
        const nextThumbLeft = (nextScrollX / session.maxScrollX) * movable;
        thumbEl.style.transform = `translateX(${nextThumbLeft}px)`;
      }
    };

    const handleMouseUp = () => {
      if (!dragSessionRef.current) return;
      dragSessionRef.current = null;
      setDraggingBarId(null);
      document.body.style.userSelect = '';
      scheduleSync();
    };

    window.addEventListener('mousemove', handleMouseMove, true);
    window.addEventListener('mouseup', handleMouseUp, true);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove, true);
      window.removeEventListener('mouseup', handleMouseUp, true);
    };
  }, [scheduleSync]);

  useEffect(() => {
    if (!isActive) {
      setBars((prev) => (prev.length > 0 ? [] : prev));
    } else if (isReady) {
      scheduleSync();
    }
  }, [isActive, isReady, scheduleSync]);

  if (bars.length === 0 || !isActive) return null;

  return (
    <>
      {bars.map((bar) => {
        const isDraggingThis = draggingBarId === bar.id;
        return (
          <div
            key={bar.id}
            data-testid="table-horizontal-scrollbar"
            style={{
              position: 'fixed',
              left: bar.left,
              top: bar.top,
              width: bar.trackWidth,
              height: 12,
              zIndex: 18,
            }}
            className={`rounded-full border transition-colors select-none cursor-pointer ${
              bar.isSticky
                ? 'bg-slate-100/95 dark:bg-zinc-900/95 border-slate-300/90 dark:border-zinc-700/90 shadow-md backdrop-blur-sm'
                : 'bg-slate-200/70 dark:bg-zinc-800/75 border-slate-300/70 dark:border-zinc-700/70'
            }`}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              if ((e.target as HTMLElement).closest('[data-scrollbar-thumb="true"]')) return;
              e.preventDefault();
              e.stopPropagation();

              const trackRect = e.currentTarget.getBoundingClientRect();
              const clickX = e.clientX - trackRect.left;
              const movable = Math.max(1, bar.trackWidth - bar.thumbWidthPx);
              const targetThumbLeft = Math.min(movable, Math.max(0, clickX - bar.thumbWidthPx / 2));
              const nextScrollX = (targetThumbLeft / movable) * bar.maxScrollX;

              scrollMapRef.current.set(bar.table, nextScrollX);
              applyTableHorizontalTransform(bar.table, nextScrollX, bar.maxScrollX);
              scheduleSync();
            }}
          >
            <div
              ref={(el) => {
                if (el) thumbRefs.current.set(bar.id, el);
                else thumbRefs.current.delete(bar.id);
              }}
              data-scrollbar-thumb="true"
              style={{
                width: bar.thumbWidthPx,
                height: 8,
                marginTop: 1,
                transform: `translateX(${bar.thumbLeftPx}px)`,
              }}
              className={`rounded-full transition-colors cursor-grab active:cursor-grabbing ${
                isDraggingThis
                  ? 'bg-sky-600 dark:bg-sky-400'
                  : 'bg-slate-400/90 hover:bg-sky-500 dark:bg-zinc-500 dark:hover:bg-sky-400'
              }`}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                dragSessionRef.current = {
                  table: bar.table,
                  barId: bar.id,
                  startX: e.clientX,
                  startScrollX: scrollMapRef.current.get(bar.table) || bar.scrollX,
                  maxScrollX: bar.maxScrollX,
                  trackWidth: bar.trackWidth,
                  thumbWidthPx: bar.thumbWidthPx,
                  contentWidth: bar.trackWidth,
                };
                setDraggingBarId(bar.id);
                document.body.style.userSelect = 'none';
              }}
            />
          </div>
        );
      })}
    </>
  );
};
