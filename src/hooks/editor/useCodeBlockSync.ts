/**
 * @file src/hooks/editor/useCodeBlockSync.ts
 * @description 在 IR 与 WYSIWYG 模式下使用可视区懒渲染与局部脏块同步机制实时着色代码块与行号
 * @module 编辑器核心 Hook
 */
import { useEffect, RefObject } from 'react';
import { enhanceCodeHighlightHtml } from '../../utils/codeHighlightEnhance';
import { getHljsStyleForTheme, DEFAULT_THEME_STYLE, type ThemeMode, type ThemeStyleId } from '../../constants/themes';

const SPECIAL_CODE_LANGS = new Set([
  'mermaid', 'echarts', 'mindmap', 'plantuml', 'flowchart',
  'graphviz', 'wavedrom', 'smiles', 'markmap', 'abc', 'math',
]);

const CODE_LANG_ALIASES: Record<string, string> = {
  vue: 'xml',
  'vue-html': 'xml',
  svelte: 'xml',
  astro: 'xml',
  wxml: 'xml',
  swan: 'xml',
  axml: 'xml',
  ttml: 'xml',
  nvue: 'xml',
  uvue: 'xml',
  xhtml: 'xml',
  svg: 'xml',
  html: 'xml',
  njk: 'xml',
  nunjucks: 'xml',
  ejs: 'xml',
  pug: 'xml',
  jade: 'xml',
  mustache: 'xml',
  wxss: 'scss',
  postcss: 'scss',
  pcss: 'scss',
  sss: 'scss',
  sass: 'scss',
  react: 'tsx',
  mts: 'typescript',
  cts: 'typescript',
  mjs: 'javascript',
  cjs: 'javascript',
  es6: 'javascript',
  jsonc: 'json',
  json5: 'json',
  tsconfig: 'json',
  mdx: 'markdown',
  env: 'ini',
  dotenv: 'ini',
  conf: 'ini',
  toml: 'ini',
  editorconfig: 'ini',
  zsh: 'bash',
  fish: 'bash',
  shellscript: 'bash',
  curl: 'bash',
  ps: 'powershell',
  ps1: 'powershell',
  pwsh: 'powershell',
};

function registerHljsAliases(hljs: any) {
  if (!hljs || typeof hljs.registerAliases !== 'function') return;
  if ((hljs as any).__mfAliasesRegistered) return;
  const groups = new Map<string, string[]>();
  Object.entries(CODE_LANG_ALIASES).forEach(([alias, target]) => {
    if (hljs.getLanguage(target) && !hljs.getLanguage(alias)) {
      const list = groups.get(target) || [];
      list.push(alias);
      groups.set(target, list);
    }
  });
  groups.forEach((aliases, target) => {
    try {
      hljs.registerAliases(aliases, { languageName: target });
    } catch {
      // 忽略个别冲突别名
    }
  });
  (hljs as any).__mfAliasesRegistered = true;
}

const AUTO_DETECT_LANGS = [
  'typescript',
  'javascript',
  'json',
  'xml',
  'css',
  'bash',
  'java',
  'sql',
  'python',
  'yaml',
];

let hljsLoadPromise: Promise<any> | null = null;

function ensureHljsAssets(theme: ThemeMode, themeStyle: ThemeStyleId): Promise<any> {
  const styleName = getHljsStyleForTheme(theme, themeStyle);
  const styleHref = `./vditor/dist/js/highlight.js/styles/${styleName}.min.css`;
  const existingStyle = document.getElementById('vditorHljsStyle') as HTMLLinkElement | null;
  if (!existingStyle) {
    const link = document.createElement('link');
    link.id = 'vditorHljsStyle';
    link.rel = 'stylesheet';
    link.type = 'text/css';
    link.href = styleHref;
    document.head.appendChild(link);
  } else if (existingStyle.getAttribute('href') !== styleHref) {
    existingStyle.setAttribute('href', styleHref);
  }

  if ((window as any).hljs) {
    registerHljsAliases((window as any).hljs);
    return Promise.resolve((window as any).hljs);
  }
  if (hljsLoadPromise) return hljsLoadPromise;

  hljsLoadPromise = new Promise((resolve) => {
    const existingScript = document.getElementById('vditorHljsScript') as HTMLScriptElement | null;
    if (existingScript) {
      const checkTimer = window.setInterval(() => {
        if ((window as any).hljs) {
          clearInterval(checkTimer);
          registerHljsAliases((window as any).hljs);
          resolve((window as any).hljs);
        }
      }, 60);
      window.setTimeout(() => {
        clearInterval(checkTimer);
        if ((window as any).hljs) registerHljsAliases((window as any).hljs);
        resolve((window as any).hljs || null);
      }, 6000);
      return;
    }

    const script = document.createElement('script');
    script.src = './vditor/dist/js/highlight.js/highlight.min.js?v=11.7.0';
    script.async = true;
    script.onload = () => {
      if (!document.getElementById('vditorHljsScript')) {
        script.id = 'vditorHljsScript';
      }
      if ((window as any).hljs) registerHljsAliases((window as any).hljs);
      resolve((window as any).hljs || null);
    };
    script.onerror = () => {
      hljsLoadPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return hljsLoadPromise;
}

function fastHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * 基于可视区侦测 (`IntersectionObserver`) 与变更脏块队列按需惰性同步 highlight.js 语法高亮、行号与横向滚动，
 * 避免在数百 KB 超大文档上同步全部代码块导致主线程卡顿。
 */
export function useCodeBlockSync(
  editorRef: RefObject<HTMLDivElement>,
  isReady: boolean,
  theme: ThemeMode,
  themeStyle: ThemeStyleId = DEFAULT_THEME_STYLE
) {
  useEffect(() => {
    const container = editorRef.current;
    if (!isReady || !container) return;

    let isSyncing = false;
    const syncedSignatures = new WeakMap<HTMLElement, string>();
    const observedBlocks = new WeakSet<HTMLElement>();
    const dirtyBlocks = new Set<HTMLElement>();
    let flushTimer: number | null = null;

    const getCodeBlockLanguage = (blockEl: HTMLElement): string => {
      const infoEl = blockEl.querySelector('[data-type="code-block-info"]');
      if (infoEl) {
        const raw = (infoEl.textContent || '').replace(/\u200B/g, '').trim().toLowerCase();
        if (raw) return raw;
      }
      const codeEl = blockEl.querySelector('pre > code') as HTMLElement | null;
      if (codeEl) {
        const match = codeEl.className.match(/language-([^\s]+)/i);
        if (match && match[1]) return match[1].toLowerCase();
      }
      return '';
    };

    const syncSingleCodeBlock = (blockEl: HTMLElement, force = false) => {
      if (isSyncing || !blockEl.isConnected) return;
      isSyncing = true;
      try {
        const isWysiwyg = blockEl.classList.contains('vditor-wysiwyg__block');
        const lang = getCodeBlockLanguage(blockEl);

        if (SPECIAL_CODE_LANGS.has(lang)) {
          blockEl.classList.add('mf-code-special');
          if (isWysiwyg) blockEl.removeAttribute('data-code-lang');
          return;
        }

        blockEl.classList.remove('mf-code-special');
        if (isWysiwyg) {
          blockEl.setAttribute('data-code-lang', lang || 'text');
        }

        const editCode = isWysiwyg
          ? (blockEl.querySelector(':scope > pre:first-child > code') as HTMLElement | null)
          : (blockEl.querySelector(':scope > pre.vditor-ir__marker--pre > code') as HTMLElement | null);
        const previewWrap = isWysiwyg
          ? (blockEl.querySelector(':scope > pre.vditor-wysiwyg__preview') as HTMLElement | null)
          : (blockEl.querySelector(':scope > .vditor-ir__preview') as HTMLElement | null);

        if (!editCode || !previewWrap) return;

        let previewCode = previewWrap.querySelector(':scope > code') as HTMLElement | null;
        if (!previewCode) {
          previewCode = previewWrap.querySelector(':scope > pre > code') as HTMLElement | null;
        }
        if (!previewCode) {
          previewCode = document.createElement('code');
          previewWrap.appendChild(previewCode);
        }

        let rawText = editCode.textContent || '';
        const lastNode = editCode.lastChild;
        if (lastNode && lastNode.nodeType === Node.ELEMENT_NODE && (lastNode as HTMLElement).tagName === 'BR') {
          if (!rawText.endsWith('\n\n')) {
            rawText += '\n';
          }
        }

        const hljs = (window as any).hljs;
        const sig = `${theme}:${lang}:${rawText.length}:${fastHash(rawText)}:${Boolean(hljs)}`;
        if (
          !force &&
          syncedSignatures.get(blockEl) === sig &&
          previewCode.dataset.mfHljs === '1' &&
          previewCode.dataset.mfSyncedSig === sig
        ) {
          return;
        }

        if (hljs) {
          registerHljsAliases(hljs);
          const mappedLang = CODE_LANG_ALIASES[lang] || lang;
          let highlighted: string;
          if (mappedLang && hljs.getLanguage(mappedLang)) {
            highlighted = enhanceCodeHighlightHtml(
              hljs.highlight(rawText, { language: mappedLang, ignoreIllegals: true }).value,
              lang || mappedLang
            );
          } else if (!lang && rawText.trim().length >= 8 && rawText.length <= 4000) {
            const auto = hljs.highlightAuto(rawText, AUTO_DETECT_LANGS);
            highlighted =
              auto && auto.relevance >= 2
                ? enhanceCodeHighlightHtml(auto.value, auto.language || '')
                : hljs.highlight(rawText, { language: 'plaintext', ignoreIllegals: true }).value;
          } else {
            highlighted = hljs.highlight(rawText, { language: 'plaintext', ignoreIllegals: true }).value;
          }
          const parts = rawText.split(/\r\n|\r|\n/);
          if (rawText.endsWith('\n') && parts.length > 1) {
            parts.pop();
          }
          const lineCount = Math.max(1, parts.length);
          const rowsHtml = `<span class="vditor-linenumber__rows">${'<span></span>'.repeat(lineCount)}</span>`;
          previewCode.className = `language-${lang || 'plaintext'} hljs vditor-linenumber`;
          previewCode.innerHTML = highlighted + rowsHtml;
          previewCode.dataset.mfHljs = '1';
          previewCode.dataset.mfSyncedSig = sig;
          syncedSignatures.set(blockEl, sig);
        }
        // 清除 Vditor 默认注入的 maxHeight 限制，使代码块完整展开展示
        if (editCode.style.maxHeight && editCode.style.maxHeight !== 'none') {
          editCode.style.maxHeight = 'none';
        }
        if (previewCode.style.maxHeight && previewCode.style.maxHeight !== 'none') {
          previewCode.style.maxHeight = 'none';
        }
        previewCode.scrollLeft = editCode.scrollLeft;
      } finally {
        isSyncing = false;
      }
    };

    // 仅当代码块进入或接近可视区域时才执行高亮同步
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            syncSingleCodeBlock(entry.target as HTMLElement);
          }
        }
      },
      { rootMargin: '800px 0px' }
    );

    const registerCodeBlocks = (root: ParentNode) => {
      root.querySelectorAll<HTMLElement>('[data-type="code-block"]').forEach((blockEl) => {
        if (!observedBlocks.has(blockEl)) {
          observedBlocks.add(blockEl);
          intersectionObserver.observe(blockEl);
        }
      });
    };

    const flushDirtyBlocks = () => {
      flushTimer = null;
      dirtyBlocks.forEach((blockEl) => syncSingleCodeBlock(blockEl));
      dirtyBlocks.clear();
    };

    const queueDirtyBlock = (blockEl: HTMLElement | null) => {
      if (!blockEl) return;
      if (!observedBlocks.has(blockEl)) {
        observedBlocks.add(blockEl);
        intersectionObserver.observe(blockEl);
      }
      dirtyBlocks.add(blockEl);
      if (flushTimer === null) {
        flushTimer = window.setTimeout(flushDirtyBlocks, 16);
      }
    };

    const handleCodeEvent = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const blockEl = target?.closest?.('[data-type="code-block"]') as HTMLElement | null;
      if (blockEl) syncSingleCodeBlock(blockEl, true);
    };

    const handleCodeScroll = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== 'CODE') return;
      const blockEl = target.closest('[data-type="code-block"]') as HTMLElement | null;
      if (!blockEl || blockEl.classList.contains('mf-code-special')) return;
      const isWysiwyg = blockEl.classList.contains('vditor-wysiwyg__block');
      const previewCode = isWysiwyg
        ? (blockEl.querySelector(':scope > pre.vditor-wysiwyg__preview > code') as HTMLElement | null)
        : (blockEl.querySelector(':scope > .vditor-ir__preview > code') as HTMLElement | null);
      if (previewCode && previewCode !== target) {
        previewCode.scrollLeft = target.scrollLeft;
      }
    };

    const events = ['input', 'keyup', 'compositionupdate', 'compositionend', 'focusin'];
    events.forEach(ev => container.addEventListener(ev, handleCodeEvent, true));
    container.addEventListener('scroll', handleCodeScroll, true);

    const observer = new MutationObserver((mutations) => {
      if (isSyncing) return;
      for (const m of mutations) {
        const node = m.target as HTMLElement | null;
        if (!node) continue;
        if (m.type === 'attributes') {
          if (node.tagName === 'CODE' && !node.closest('.vditor-ir__preview, .vditor-wysiwyg__preview')) {
            queueDirtyBlock(node.closest('[data-type="code-block"]') as HTMLElement | null);
          }
          continue;
        }
        const inPreview = node.closest?.('.vditor-ir__preview, .vditor-wysiwyg__preview');
        if (inPreview) {
          const previewCode = inPreview.querySelector('code') as HTMLElement | null;
          if (previewCode && previewCode.dataset.mfHljs === '1') {
            continue;
          }
          queueDirtyBlock(node.closest?.('[data-type="code-block"]') as HTMLElement | null);
          continue;
        }
        const blockEl = node.closest?.('[data-type="code-block"]') as HTMLElement | null;
        if (blockEl) {
          queueDirtyBlock(blockEl);
        } else if (m.addedNodes.length > 0) {
          m.addedNodes.forEach((added) => {
            if (added.nodeType === Node.ELEMENT_NODE) {
              const el = added as HTMLElement;
              if (el.getAttribute('data-type') === 'code-block') {
                queueDirtyBlock(el);
              } else if (el.querySelector('[data-type="code-block"]')) {
                registerCodeBlocks(el);
                el.querySelectorAll<HTMLElement>('[data-type="code-block"]').forEach((childBlock) => {
                  queueDirtyBlock(childBlock);
                });
              }
            }
          });
        }
      }
    });

    const irEl = container.querySelector('.vditor-ir');
    const wysiwygEl = container.querySelector('.vditor-wysiwyg');
    const observeOpts = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] };
    if (irEl) observer.observe(irEl, observeOpts);
    if (wysiwygEl) observer.observe(wysiwygEl, observeOpts);

    registerCodeBlocks(container);

    let disposed = false;
    void ensureHljsAssets(theme, themeStyle).then((loadedHljs) => {
      if (disposed || !loadedHljs) return;
      intersectionObserver.disconnect();
      // 先批量读取全部几何位置再统一写入 DOM，避免读写交错触发强制重排
      const blocks = Array.from(container.querySelectorAll<HTMLElement>('[data-type="code-block"]'));
      const viewportBottom = window.innerHeight + 800;
      const visibleBlocks: HTMLElement[] = [];
      for (const blockEl of blocks) {
        intersectionObserver.observe(blockEl);
        const rect = blockEl.getBoundingClientRect();
        if (rect.bottom >= -800 && rect.top <= viewportBottom) {
          visibleBlocks.push(blockEl);
        }
      }
      for (const blockEl of visibleBlocks) {
        syncSingleCodeBlock(blockEl);
      }
    });

    return () => {
      disposed = true;
      if (flushTimer !== null) clearTimeout(flushTimer);
      intersectionObserver.disconnect();
      observer.disconnect();
      events.forEach(ev => container.removeEventListener(ev, handleCodeEvent, true));
      container.removeEventListener('scroll', handleCodeScroll, true);
    };
  }, [editorRef, isReady, theme, themeStyle]);
}
