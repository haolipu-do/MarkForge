/**
 * @file src/utils/exportRenderer.ts
 * @description 使用 Vditor 离线渲染引擎将 Markdown 文档转换为包含公式、代码高亮与 Mermaid 图表的完整导出 HTML 片段
 * @module 文档导出渲染模块
 */
import Vditor from 'vditor';
import { applyImageSizesInContainer } from './imageResize';

function escapeHtmlFallback(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Computes a `file://` base directory URL for resolving relative local assets (such as `./assets/image.png`)
 * inside exported HTML/PDF/PNG documents.
 */
export function getDocumentBaseHref(filePath?: string): string | undefined {
  if (!filePath) return undefined;
  const normalized = filePath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  if (lastSlash < 0) return undefined;
  const dir = normalized.slice(0, lastSlash + 1);
  if (/^[a-zA-Z]:\//.test(dir)) {
    return `file:///${encodeURI(dir)}`;
  }
  if (dir.startsWith('/')) {
    return `file://${encodeURI(dir)}`;
  }
  return undefined;
}

function snapshotHeadLink(id: string): { existed: boolean; href: string | null } {
  const el = document.getElementById(id) as HTMLLinkElement | null;
  return { existed: Boolean(el), href: el?.getAttribute('href') ?? null };
}

function restoreHeadLink(id: string, snap: { existed: boolean; href: string | null }) {
  const el = document.getElementById(id) as HTMLLinkElement | null;
  if (!snap.existed) {
    el?.remove();
    return;
  }
  if (snap.href) {
    if (el) {
      if (el.getAttribute('href') !== snap.href) {
        el.setAttribute('href', snap.href);
      }
    } else {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.type = 'text/css';
      link.href = snap.href;
      document.head.appendChild(link);
    }
  }
}

/**
 * Renders raw Markdown offscreen using Vditor.preview so KaTeX, highlight.js, Mermaid SVGs,
 * task lists, and tables are fully materialized regardless of the current editor view mode.
 * Preserves the live editor's global #vditorContentTheme and #vditorHljsStyle <link> tags
 * so exporting light-themed PDFs in dark mode never mutates the main window appearance.
 */
export async function renderMarkdownForExport(
  markdown: string,
  theme: 'light' | 'dark'
): Promise<string> {
  const activeUiTheme: 'light' | 'dark' = document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'light';
  const contentThemeSnap = snapshotHeadLink('vditorContentTheme');
  const hljsStyleSnap = snapshotHeadLink('vditorHljsStyle');

  const container = document.createElement('div');
  container.className = 'vditor-reset markforge-export-host';
  container.style.cssText =
    'position:fixed;left:-99999px;top:0;width:860px;opacity:0;pointer-events:none;z-index:-1;';
  document.body.appendChild(container);

  try {
    await Vditor.preview(container, markdown || '', {
      cdn: './vditor',
      mode: theme,
      theme: {
        current: activeUiTheme,
      },
      hljs: {
        style: activeUiTheme === 'dark' ? 'atom-one-dark' : 'github',
        lineNumber: true,
      },
      math: {
        engine: 'KaTeX',
        inlineDigit: true,
      },
      markdown: {
        autoSpace: true,
        toc: true,
      },
    });

    // Wait briefly so async Mermaid/chart SVG layout settles cleanly
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => setTimeout(resolve, 120));
    });

    container.querySelectorAll('.vditor-copy').forEach(el => el.remove());
    container.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
    applyImageSizesInContainer(container);

    const rendered = container.innerHTML.trim();
    if (rendered) return rendered;
  } catch (err) {
    console.warn('renderMarkdownForExport fallback triggered:', err);
  } finally {
    container.remove();
    restoreHeadLink('vditorContentTheme', contentThemeSnap);
    restoreHeadLink('vditorHljsStyle', hljsStyleSnap);
  }

  const vditor = (window as any).__vditor;
  if (vditor?.getHTML) {
    try {
      return vditor.getHTML();
    } catch {}
  }

  return `<pre><code>${escapeHtmlFallback(markdown || '')}</code></pre>`;
}
