/**
 * @file src/utils/editorPrefs.ts
 * @description 管理编辑器显示偏好（字号缩放、行高、正文阅读宽度），通过 CSS 变量与 data 属性无损应用到所有主题
 * @module 编辑器偏好模块
 */

export type ContentWidthPreset = 'compact' | 'standard' | 'wide' | 'full';

export interface EditorPrefs {
  zoomPercent: number;
  contentWidth: ContentWidthPreset;
  lineHeight: number | null;
}

export const EDITOR_PREFS_STORAGE_KEY = 'markforge-editor-prefs-v1';
export const ZOOM_MIN = 70;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;

export const DEFAULT_EDITOR_PREFS: EditorPrefs = {
  zoomPercent: 100,
  contentWidth: 'full',
  lineHeight: null,
};

const BASE_DOC_FONT_PX = 16;

export function clampZoomPercent(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value)));
}

export function loadEditorPrefs(): EditorPrefs {
  try {
    const raw = localStorage.getItem(EDITOR_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EDITOR_PREFS };
    const parsed = JSON.parse(raw) as Partial<EditorPrefs>;
    const contentWidth: ContentWidthPreset =
      parsed.contentWidth === 'compact' ||
      parsed.contentWidth === 'standard' ||
      parsed.contentWidth === 'wide' ||
      parsed.contentWidth === 'full'
        ? parsed.contentWidth
        : 'full';
    const lineHeight =
      typeof parsed.lineHeight === 'number' && parsed.lineHeight >= 1.2 && parsed.lineHeight <= 2.6
        ? Number(parsed.lineHeight.toFixed(2))
        : null;
    return {
      zoomPercent: clampZoomPercent(typeof parsed.zoomPercent === 'number' ? parsed.zoomPercent : 100),
      contentWidth,
      lineHeight,
    };
  } catch {
    return { ...DEFAULT_EDITOR_PREFS };
  }
}

export function saveEditorPrefs(prefs: EditorPrefs): void {
  try {
    localStorage.setItem(EDITOR_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // 忽略存储配额异常
  }
}

/**
 * 将编辑区偏好写入根节点样式：缩放为 100% 且未自定义行高时移除内联变量，自动恢复当前主题默认值
 */
export function applyEditorPrefsToDocument(prefs: EditorPrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (prefs.zoomPercent === 100) {
    root.style.removeProperty('--doc-font-size');
  } else {
    const px = Number(((BASE_DOC_FONT_PX * prefs.zoomPercent) / 100).toFixed(2));
    root.style.setProperty('--doc-font-size', `${px}px`);
  }

  if (prefs.lineHeight === null) {
    root.style.removeProperty('--doc-line-height');
  } else {
    root.style.setProperty('--doc-line-height', String(prefs.lineHeight));
  }

  if (prefs.contentWidth === 'full') {
    root.removeAttribute('data-mf-width');
  } else {
    root.setAttribute('data-mf-width', prefs.contentWidth);
  }
}
