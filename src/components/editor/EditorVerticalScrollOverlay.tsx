/**
 * @file src/components/editor/EditorVerticalScrollOverlay.tsx
 * @description 为编辑区主滚动容器渲染宽触发区（24px）且支持小手/抓手光标与即时拖拽的自定义悬浮垂直滚动条（带指标缓存与合成层位移动画，保障 50万+ 字符大文档丝滑滚动）
 * @module 核心编辑器子组件
 */
import React, { useEffect, useRef } from 'react';

interface EditorVerticalScrollOverlayProps {
  editorRef: React.RefObject<HTMLDivElement>;
  isReady: boolean;
  isActive?: boolean;
  editorMode: string;
}

interface CachedMetrics {
  rectTop: number;
  rectHeight: number;
  rectRight: number;
  scrollHeight: number;
  clientHeight: number;
  maxScroll: number;
  usableHeight: number;
  thumbHeight: number;
  maxThumbTop: number;
  dirty: boolean;
}

interface ScrollbarEntry {
  el: HTMLElement;
  track: HTMLDivElement;
  thumb: HTMLDivElement;
  cache: CachedMetrics;
  lastThumbTop: number;
  lastVisible: boolean;
}

interface DragState {
  entry: ScrollbarEntry;
  pointerId: number;
  grabOffset: number;
}

const SCROLLER_SELECTOR =
  '.vditor-wysiwyg .vditor-reset, .vditor-ir .vditor-reset, .vditor-preview .vditor-reset, .vditor-sv';
const TRACK_WIDTH = 24;
const RIGHT_INSET = 2;
const MIN_THUMB_HEIGHT = 36;
const VERT_PAD = 4;

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function setScrollTopInstant(el: HTMLElement, top: number) {
  try {
    el.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  } catch {
    el.scrollTop = top;
  }
}

function refreshMetrics(entry: ScrollbarEntry, layer: HTMLElement): boolean {
  const { el, track, thumb, cache } = entry;
  if (!el.isConnected) {
    if (entry.lastVisible) {
      track.style.display = 'none';
      entry.lastVisible = false;
    }
    return false;
  }

  const rect = el.getBoundingClientRect();
  const layerRect = layer.getBoundingClientRect();
  if (rect.width < 40 || rect.height < 40) {
    if (entry.lastVisible) {
      track.style.display = 'none';
      entry.lastVisible = false;
    }
    cache.dirty = false;
    return false;
  }

  const scrollHeight = el.scrollHeight;
  const clientHeight = el.clientHeight;
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const usableHeight = Math.max(0, rect.height - VERT_PAD * 2);
  const ratio = scrollHeight > 0 ? clientHeight / scrollHeight : 1;
  const thumbHeight = clamp(Math.round(usableHeight * ratio), MIN_THUMB_HEIGHT, usableHeight);
  const maxThumbTop = Math.max(0, usableHeight - thumbHeight);

  cache.rectTop = rect.top;
  cache.rectHeight = rect.height;
  cache.rectRight = rect.right;
  cache.scrollHeight = scrollHeight;
  cache.clientHeight = clientHeight;
  cache.maxScroll = maxScroll;
  cache.usableHeight = usableHeight;
  cache.thumbHeight = thumbHeight;
  cache.maxThumbTop = maxThumbTop;
  cache.dirty = false;

  if (maxScroll <= 2) {
    if (entry.lastVisible) {
      track.style.display = 'none';
      entry.lastVisible = false;
    }
    return false;
  }

  if (!entry.lastVisible) {
    track.style.display = 'block';
    entry.lastVisible = true;
  }
  const relTop = rect.top - layerRect.top;
  const relLeft = Math.max(0, rect.right - layerRect.left - TRACK_WIDTH - RIGHT_INSET);
  track.style.top = `${relTop}px`;
  track.style.height = `${rect.height}px`;
  track.style.left = `${relLeft}px`;
  track.style.width = `${TRACK_WIDTH}px`;
  thumb.style.height = `${thumbHeight}px`;
  return true;
}

function syncThumbPosition(entry: ScrollbarEntry, layer: HTMLElement) {
  const { el, thumb, cache } = entry;
  if (cache.dirty || el.scrollHeight !== cache.scrollHeight) {
    if (!refreshMetrics(entry, layer)) return;
  } else if (cache.maxScroll <= 2) {
    return;
  }
  const thumbTop = cache.maxScroll > 0 ? (el.scrollTop / cache.maxScroll) * cache.maxThumbTop : 0;
  if (Math.abs(thumbTop - entry.lastThumbTop) >= 0.25) {
    entry.lastThumbTop = thumbTop;
    thumb.style.transform = `translate3d(0, ${thumbTop}px, 0)`;
  }
}

export const EditorVerticalScrollOverlay: React.FC<EditorVerticalScrollOverlayProps> = ({
  editorRef,
  isReady,
  isActive = true,
  editorMode,
}) => {
  const layerRef = useRef<HTMLDivElement>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const syncTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    if (layer) {
      layer.style.display = isActive ? '' : 'none';
    }
    if (isActive) {
      syncTriggerRef.current?.();
    }
  }, [isActive]);

  useEffect(() => {
    const layer = layerRef.current;
    const container = editorRef.current;
    if (!layer || !container || !isReady) return;

    const entries = new Map<HTMLElement, ScrollbarEntry>();
    let rafId: number | null = null;
    let activeDrag: DragState | null = null;

    const clearDraggingState = (track?: HTMLDivElement, pointerId?: number) => {
      if (track && pointerId !== undefined) {
        try {
          track.releasePointerCapture(pointerId);
        } catch {
          // ignore
        }
      }
      if (track) track.classList.remove('mf-dragging');
      document.documentElement.classList.remove('mf-vscroll-dragging');
      activeDrag = null;
    };

    const scheduleSync = () => {
      if (!isActiveRef.current) return;
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!isActiveRef.current) return;
        entries.forEach((entry) => syncThumbPosition(entry, layer));
      });
    };

    const markAllDirty = () => {
      entries.forEach((entry) => {
        entry.cache.dirty = true;
      });
      scheduleSync();
    };
    syncTriggerRef.current = markAllDirty;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((roEntries) => {
            for (const ro of roEntries) {
              const entry = entries.get(ro.target as HTMLElement);
              if (entry) entry.cache.dirty = true;
            }
            scheduleSync();
          })
        : null;

    const createEntry = (el: HTMLElement): ScrollbarEntry => {
      const track = document.createElement('div');
      track.className = 'mf-vscroll-track';
      track.setAttribute('data-testid', 'editor-vertical-scrollbar');
      const thumb = document.createElement('div');
      thumb.className = 'mf-vscroll-thumb';
      track.appendChild(thumb);
      layer.appendChild(track);

      const entry: ScrollbarEntry = {
        el,
        track,
        thumb,
        cache: {
          rectTop: 0,
          rectHeight: 0,
          rectRight: 0,
          scrollHeight: -1,
          clientHeight: 0,
          maxScroll: 0,
          usableHeight: 0,
          thumbHeight: MIN_THUMB_HEIGHT,
          maxThumbTop: 0,
          dirty: true,
        },
        lastThumbTop: -1,
        lastVisible: false,
      };

      const onElScroll = () => scheduleSync();
      el.addEventListener('scroll', onElScroll, { passive: true });
      (entry as any)._cleanupScroll = () => el.removeEventListener('scroll', onElScroll);

      track.addEventListener(
        'wheel',
        (e: WheelEvent) => {
          if (!el.isConnected) return;
          e.preventDefault();
          try {
            el.scrollBy({ top: e.deltaY, left: e.deltaX, behavior: 'auto' });
          } catch {
            el.scrollTop += e.deltaY;
            el.scrollLeft += e.deltaX;
          }
          scheduleSync();
        },
        { passive: false }
      );

      track.addEventListener('pointerdown', (e: PointerEvent) => {
        if (e.button !== 0 || !el.isConnected) return;
        e.preventDefault();
        e.stopPropagation();

        if (!refreshMetrics(entry, layer)) return;
        const m = entry.cache;
        if (m.maxScroll <= 0 || m.maxThumbTop <= 0) return;

        const thumbRect = thumb.getBoundingClientRect();
        const onThumb = e.clientY >= thumbRect.top && e.clientY <= thumbRect.bottom;
        let grabOffset: number;

        if (onThumb) {
          grabOffset = e.clientY - thumbRect.top;
        } else {
          grabOffset = m.thumbHeight / 2;
          const nextTop = clamp(e.clientY - m.rectTop - VERT_PAD - grabOffset, 0, m.maxThumbTop);
          setScrollTopInstant(el, (nextTop / m.maxThumbTop) * m.maxScroll);
        }

        activeDrag = { entry, pointerId: e.pointerId, grabOffset };
        track.classList.add('mf-dragging');
        document.documentElement.classList.add('mf-vscroll-dragging');
        try {
          track.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        syncThumbPosition(entry, layer);
      });

      track.addEventListener('pointermove', (e: PointerEvent) => {
        if (!activeDrag || activeDrag.entry !== entry || activeDrag.pointerId !== e.pointerId) return;
        e.preventDefault();
        const m = entry.cache;
        if (m.maxScroll <= 0 || m.maxThumbTop <= 0) return;
        const nextTop = clamp(
          e.clientY - m.rectTop - VERT_PAD - activeDrag.grabOffset,
          0,
          m.maxThumbTop
        );
        setScrollTopInstant(el, (nextTop / m.maxThumbTop) * m.maxScroll);
        syncThumbPosition(entry, layer);
      });

      const endDrag = (e?: PointerEvent) => {
        if (!activeDrag || activeDrag.entry !== entry) return;
        if (e && activeDrag.pointerId !== e.pointerId) return;
        clearDraggingState(track, activeDrag.pointerId);
        scheduleSync();
      };

      track.addEventListener('pointerup', endDrag);
      track.addEventListener('pointercancel', endDrag);

      resizeObserver?.observe(el);
      return entry;
    };

    const discoverScrollers = () => {
      const nodes = Array.from(container.querySelectorAll<HTMLElement>(SCROLLER_SELECTOR));
      const alive = new Set<HTMLElement>();

      for (const el of nodes) {
        alive.add(el);
        let entry = entries.get(el);
        if (!entry) {
          entry = createEntry(el);
          entries.set(el, entry);
        }
        entry.cache.dirty = true;
      }

      entries.forEach((entry, el) => {
        if (!alive.has(el) || !el.isConnected) {
          if (activeDrag?.entry === entry) clearDraggingState(entry.track, activeDrag.pointerId);
          (entry as any)._cleanupScroll?.();
          resizeObserver?.unobserve(el);
          entry.track.remove();
          entries.delete(el);
        }
      });

      scheduleSync();
    };

    const handleWindowBlur = () => {
      if (activeDrag) clearDraggingState(activeDrag.entry.track, activeDrag.pointerId);
    };
    const handleWindowPointerUp = () => {
      if (activeDrag) {
        clearDraggingState(activeDrag.entry.track, activeDrag.pointerId);
        scheduleSync();
      }
    };

    // 仅浅监听 container 子节点变化与输入事件，避免 50万+ 字符文档上的全树属性监听开销
    const shallowObserver = new MutationObserver(discoverScrollers);
    shallowObserver.observe(container, { childList: true });

    let inputTimer: number | null = null;
    const handleInput = () => {
      if (inputTimer !== null) return;
      inputTimer = window.setTimeout(() => {
        inputTimer = null;
        markAllDirty();
      }, 200);
    };

    container.addEventListener('input', handleInput, true);
    window.addEventListener('resize', markAllDirty);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('pointerup', handleWindowPointerUp);

    discoverScrollers();
    const t1 = window.setTimeout(discoverScrollers, 150);
    const t2 = window.setTimeout(discoverScrollers, 600);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (inputTimer !== null) window.clearTimeout(inputTimer);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      shallowObserver.disconnect();
      resizeObserver?.disconnect();
      container.removeEventListener('input', handleInput, true);
      window.removeEventListener('resize', markAllDirty);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      if (activeDrag) clearDraggingState(activeDrag.entry.track, activeDrag.pointerId);
      entries.forEach((entry) => {
        (entry as any)._cleanupScroll?.();
        entry.track.remove();
      });
      entries.clear();
    };
  }, [editorRef, isReady, editorMode]);

  return <div ref={layerRef} className="mf-vscroll-layer" />;
};
