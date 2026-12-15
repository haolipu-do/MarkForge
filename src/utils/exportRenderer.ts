/**
 * @file src/utils/exportRenderer.ts
 * @description 使用 Vditor 离线渲染引擎将 Markdown 文档转换为包含公式、代码高亮与 Mermaid 图表的完整导出 HTML 片段
 * @module 文档导出渲染模块
 */
import Vditor from 'vditor';
import { DEFAULT_THEME_STYLE, getHljsStyleForTheme, type ThemeStyleId } from '../constants/themes';
import { applyImageSizesInContainer } from './imageResize';
import { applyTableColumnWidthsInContainer } from './tableColumnResize';

function escapeHtmlFallback(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 计算文档所在目录的 `file://` 基准路径，用于解析导出 HTML/PDF/PNG 中的相对本地图片资产（如 `./assets/image.png`）。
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
 * 使用 Vditor.preview 离屏渲染原始 Markdown，使 KaTeX 公式、highlight.js 高亮、Mermaid SVG、
 * 任务列表与表格在任意编辑视图下都能完整产出；同时保留主窗口全局 #vditorContentTheme 与 #vditorHljsStyle 标签，
 * 避免深色模式下导出浅色 PDF 时影响主编辑区配色。
 */
export async function renderMarkdownForExport(
  markdown: string,
  theme: 'light' | 'dark',
  themeStyle: ThemeStyleId = DEFAULT_THEME_STYLE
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
        style: getHljsStyleForTheme(activeUiTheme, themeStyle),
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

    // 短暂等待异步 Mermaid/图表 SVG 布局完全稳定
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => setTimeout(resolve, 120));
    });

    container.querySelectorAll('.vditor-copy').forEach(el => el.remove());
    container.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
    applyImageSizesInContainer(container);
    applyTableColumnWidthsInContainer(container);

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
