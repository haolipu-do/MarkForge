/**
 * @file src/themes/liquid-glass/pointerEngine.ts
 * @description 高性能零 React 重渲染的液态玻璃指针光学引擎：隔离 CSS 变量至独立底景层、缓存元素几何 Rect、正文区早退，并驱动纯 GPU 追光与双层焦散波纹
 * @module 液态玻璃显示风格模块
 */
import type { GlassLensBucket } from './refractionMap';

const INTERACTIVE_SELECTOR = [
  'button',
  '[role="button"]',
  '[role="menuitem"]',
  '.mf-tab-active',
  'main > div:first-child:not(.flex-1) > div',
  '.theme-switch',
  '[data-lg-surface]',
  '.table-quick-pill',
  '.table-toolbar-popover',
  '.context-menu-popover',
  '.context-menu-submenu',
  '.vditor-panel--arrow',
  '.vditor-hint',
  '[data-radix-popper-content-wrapper] [role="menu"]',
  '[role="dialog"]',
  '.lg-file-row',
].join(',');

/** 避免在纯编辑正文、代码区或文本输入内部挂载光学特效 */
const EXCLUDED_LENS_SELECTOR = '.vditor-reset, .vditor-sv, .mf-txt-lines, .mf-docx-stage, textarea, input';

const OVERLAY_LENS_SELECTOR = [
  '.table-quick-pill',
  '.table-toolbar-popover',
  '.context-menu-popover',
  '.context-menu-submenu',
  '.vditor-panel--arrow',
  '.vditor-hint',
  '[data-radix-popper-content-wrapper] [role="menu"]',
  '[role="dialog"]',
  '.mf-lg-floating',
].join(',');

function pickLensBucket(el: HTMLElement, rect: DOMRect): GlassLensBucket | null {
  // 浮窗/下拉菜单卡片由外层高斯模糊负责清晰可读，避免 SVG 位移滤镜冲淡模糊
  if (
    el.matches(
      '[role="dialog"], [role="menu"], [role="menuitem"], .context-menu-popover, .context-menu-submenu, .table-toolbar-popover, .vditor-panel--arrow, .vditor-hint'
    )
  ) {
    return null;
  }
  if (el.matches('.table-quick-pill')) return 'pill';
  if (rect.width < 20 || rect.height < 18) return null;
  if (
    el.matches('.mf-tab-active, main > div:first-child:not(.flex-1) > div') ||
    (rect.height <= 40 && rect.width >= 90 && rect.width <= 240)
  ) {
    return 'tab';
  }
  if (rect.width >= 240 && rect.height >= 80) return 'panel';
  if (rect.width >= 92 && rect.height <= 48 && getComputedStyle(el).borderRadius.includes('999')) {
    return 'pill';
  }
  return 'btn';
}

function clearOpticalAttrs(el: HTMLElement | null) {
  if (!el) return;
  el.removeAttribute('data-lg-hover');
  el.removeAttribute('data-lg-press');
  el.removeAttribute('data-lg-lens');
  el.removeAttribute('data-lg-pos');
  el.style.removeProperty('--lg-px');
  el.style.removeProperty('--lg-py');
  el.style.removeProperty('--lg-angle');
  el.style.removeProperty('--lg-glow-o');
}

function ensureRelativeIfStatic(el: HTMLElement) {
  if (el.hasAttribute('data-lg-pos')) return;
  if (getComputedStyle(el).position === 'static') {
    el.setAttribute('data-lg-pos', 'rel');
  }
}

function updateElementOptics(el: HTMLElement, rect: DOMRect, clientX: number, clientY: number) {
  if (rect.width <= 0 || rect.height <= 0) return;

  const lx = clientX - rect.left;
  const ly = clientY - rect.top;
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  const dx = lx - cx;
  const dy = ly - cy;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;

  // 指针越靠近边缘，折射光感越强（边缘 1.0，中心 0.62）
  const edgeFactor = Math.min(
    1,
    0.62 + Math.hypot(dx / Math.max(1, cx), dy / Math.max(1, cy)) * 0.42
  );

  el.style.setProperty('--lg-px', `${lx.toFixed(0)}px`);
  el.style.setProperty('--lg-py', `${ly.toFixed(0)}px`);
  el.style.setProperty('--lg-angle', `${angleDeg.toFixed(1)}deg`);
  el.style.setProperty('--lg-glow-o', edgeFactor.toFixed(2));
}

function spawnCausticRipple(target: HTMLElement, rect: DOMRect, clientX: number, clientY: number) {
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'IMG') return;
  if (rect.width < 16 || rect.height < 16) return;

  ensureRelativeIfStatic(target);
  if (getComputedStyle(target).position === 'static') return;

  const left = `${(clientX - rect.left).toFixed(0)}px`;
  const top = `${(clientY - rect.top).toFixed(0)}px`;
  const size = Math.max(rect.width, rect.height) * 1.65;

  const ring = document.createElement('span');
  ring.className = 'lg-caustic-ring';
  ring.style.width = `${size}px`;
  ring.style.height = `${size}px`;
  ring.style.left = left;
  ring.style.top = top;

  const ripple = document.createElement('span');
  ripple.className = 'lg-caustic-ripple';
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = left;
  ripple.style.top = top;

  target.appendChild(ripple);
  target.appendChild(ring);
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
  ring.addEventListener('animationend', () => ring.remove(), { once: true });
  window.setTimeout(() => {
    ripple.remove();
    ring.remove();
  }, 850);
}

/**
 * 启动全局液态玻璃光学交互引擎，返回清理函数
 * 仅在 data-mf-style="liquid-glass" 时调用，切换至其他风格时彻底释放事件与属性
 */
export function startLiquidGlassPointerEngine(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let activeEl: HTMLElement | null = null;
  let activeRect: DOMRect | null = null;
  let activeOverlay: HTMLElement | null = null;
  let activeOverlayRect: DOMRect | null = null;
  let pressedEl: HTMLElement | null = null;
  let pressTimer = 0;
  let pendingX = 0;
  let pendingY = 0;
  let pendingTarget: EventTarget | null = null;
  let rafId = 0;
  let winW = Math.max(1, window.innerWidth);
  let winH = Math.max(1, window.innerHeight);

  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const getBackdropEl = () => document.querySelector<HTMLElement>('.lg-backdrop');
  const getAuraEl = () => document.querySelector<HTMLElement>('.lg-cursor-aura');

  const invalidateRects = () => {
    activeRect = null;
    activeOverlayRect = null;
    winW = Math.max(1, window.innerWidth);
    winH = Math.max(1, window.innerHeight);
  };

  const flushPointerMove = () => {
    rafId = 0;
    const rawTarget = pendingTarget instanceof Element ? pendingTarget : null;
    if (!rawTarget) {
      clearOpticalAttrs(activeEl);
      clearOpticalAttrs(activeOverlay);
      activeEl = null;
      activeRect = null;
      activeOverlay = null;
      activeOverlayRect = null;
      return;
    }

    const isNative = document.documentElement.dataset.lgNative === 'true';

    // 仅直接更新独立 GPU 图层 transform，绝不往 <html> 根节点写变量以杜绝全页 RecalcStyle
    const auraEl = getAuraEl();
    if (auraEl) {
      auraEl.style.transform = `translate3d(${pendingX.toFixed(0)}px, ${pendingY.toFixed(0)}px, 0) translate(-50%, -50%)`;
    }

    // 非原生 Acrylic 模式下才更新底景极光视差（作用域隔离在 .lg-backdrop 内）
    if (!isNative) {
      const backdropEl = getBackdropEl();
      if (backdropEl) {
        const nx = (pendingX / winW - 0.5) * 2;
        const ny = (pendingY / winH - 0.5) * 2;
        backdropEl.style.setProperty('--lg-view-x', `${(nx * 24).toFixed(1)}px`);
        backdropEl.style.setProperty('--lg-view-y', `${(ny * 18).toFixed(1)}px`);
      }
    }

    // 编辑正文区域快速早退：打字、划选与长文滚动期间零额外 DOM 查询与回流开销
    if (rawTarget.closest(EXCLUDED_LENS_SELECTOR)) {
      if (activeEl) {
        clearOpticalAttrs(activeEl);
        activeEl = null;
        activeRect = null;
      }
      if (activeOverlay) {
        clearOpticalAttrs(activeOverlay);
        activeOverlay = null;
        activeOverlayRect = null;
      }
      return;
    }

    // 1. 追踪最内层交互元素（仅切入新控件或尺寸失效时测量一次 Rect）
    const nextEl = rawTarget.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
    if (nextEl !== activeEl) {
      clearOpticalAttrs(activeEl);
      activeEl = nextEl;
      activeRect = null;
      if (activeEl) {
        activeRect = activeEl.getBoundingClientRect();
        ensureRelativeIfStatic(activeEl);
        activeEl.setAttribute('data-lg-hover', 'true');
        // 原生 Win11 Acrylic 模式下按钮/标签走纯 GPU 光影，避免昂贵的 SVG feDisplacementMap 离屏回读
        if (!isNative) {
          const bucket = pickLensBucket(activeEl, activeRect);
          if (bucket) {
            activeEl.setAttribute('data-lg-lens', bucket);
          }
        }
      }
    }

    if (activeEl) {
      if (!activeRect) activeRect = activeEl.getBoundingClientRect();
      updateElementOptics(activeEl, activeRect, pendingX, pendingY);
    }

    // 2. 同时追踪外层浮窗容器
    const foundOverlay = rawTarget.closest(OVERLAY_LENS_SELECTOR) as HTMLElement | null;
    const nextOverlay = foundOverlay && foundOverlay !== activeEl ? foundOverlay : null;
    if (nextOverlay !== activeOverlay) {
      clearOpticalAttrs(activeOverlay);
      activeOverlay = nextOverlay;
      activeOverlayRect = null;
      if (activeOverlay) {
        activeOverlayRect = activeOverlay.getBoundingClientRect();
        ensureRelativeIfStatic(activeOverlay);
        activeOverlay.setAttribute('data-lg-hover', 'true');
      }
    }

    if (activeOverlay) {
      if (!activeOverlayRect) activeOverlayRect = activeOverlay.getBoundingClientRect();
      updateElementOptics(activeOverlay, activeOverlayRect, pendingX, pendingY);
    }
  };

  const handlePointerMove = (e: PointerEvent) => {
    pendingX = e.clientX;
    pendingY = e.clientY;
    pendingTarget = e.target;
    if (!rafId) {
      rafId = window.requestAnimationFrame(flushPointerMove);
    }
  };

  const handlePointerDown = (e: PointerEvent) => {
    const rawTarget = e.target instanceof Element ? e.target : null;
    if (!rawTarget || rawTarget.closest(EXCLUDED_LENS_SELECTOR)) return;

    const candidate = rawTarget.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
    if (!candidate) return;

    if (pressTimer) {
      window.clearTimeout(pressTimer);
      pressTimer = 0;
    }
    if (pressedEl && pressedEl !== candidate) {
      pressedEl.removeAttribute('data-lg-press');
    }

    pressedEl = candidate;
    const rect =
      candidate === activeEl && activeRect ? activeRect : candidate.getBoundingClientRect();
    ensureRelativeIfStatic(pressedEl);
    pressedEl.setAttribute('data-lg-press', 'true');
    updateElementOptics(pressedEl, rect, e.clientX, e.clientY);

    if (!reducedMotionMq.matches) {
      spawnCausticRipple(pressedEl, rect, e.clientX, e.clientY);
    }
  };

  const handlePointerUp = () => {
    if (pressedEl) {
      const el = pressedEl;
      pressedEl = null;
      pressTimer = window.setTimeout(() => {
        el.removeAttribute('data-lg-press');
        pressTimer = 0;
      }, 160);
    }
  };

  const handlePointerLeave = () => {
    clearOpticalAttrs(activeEl);
    clearOpticalAttrs(activeOverlay);
    activeEl = null;
    activeRect = null;
    activeOverlay = null;
    activeOverlayRect = null;
  };

  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('pointerdown', handlePointerDown, { passive: true });
  window.addEventListener('pointerup', handlePointerUp, { passive: true });
  window.addEventListener('pointercancel', handlePointerUp, { passive: true });
  window.addEventListener('resize', invalidateRects, { passive: true });
  window.addEventListener('scroll', invalidateRects, { passive: true, capture: true });
  document.documentElement.addEventListener('mouseleave', handlePointerLeave, { passive: true });

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    if (pressTimer) window.clearTimeout(pressTimer);
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerdown', handlePointerDown);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerUp);
    window.removeEventListener('resize', invalidateRects);
    window.removeEventListener('scroll', invalidateRects, true);
    document.documentElement.removeEventListener('mouseleave', handlePointerLeave);
    clearOpticalAttrs(activeEl);
    clearOpticalAttrs(activeOverlay);
    if (pressedEl) pressedEl.removeAttribute('data-lg-press');
    document.querySelectorAll('.lg-caustic-ripple, .lg-caustic-ring').forEach(node => node.remove());
  };
}
