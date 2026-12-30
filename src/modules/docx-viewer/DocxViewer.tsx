/**
 * @file src/modules/docx-viewer/DocxViewer.tsx
 * @description 独立只读 Word (.docx) 查看器组件，支持宽屏居中排版 / 原版页宽切换、内置多信号大纲导航、缩放、Ctrl+F 页内查找、暗色护眼与可选 Markdown 副本提取
 * @module docx-viewer
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Eye,
  FileSpreadsheet,
  FileText,
  ListTree,
  Loader2,
  Maximize2,
  Moon,
  PanelLeftClose,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import './docx-viewer.css';
import type {
  DocxDocumentStats,
  DocxHeadingItem,
  DocxLayoutMode,
  DocxPaperTone,
  DocxPreviewImageItem,
  DocxViewerProps,
} from './types';
import { DocxImageLightbox } from './DocxImageLightbox';
import { buildDocxOutline, extractXmlOutlineHints } from './outline';
import {
  clearDocxSearchHighlights,
  computeDocxStats,
  detectLegacyDocSignature,
  extractDocxMarkdown,
  extractPreviewImages,
  formatByteSize,
  highlightDocxSearchMatches,
  isSupportedDocxBytes,
  normalizeBinaryData,
} from './utils';

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.0;
const ZOOM_STEP = 0.15;
const LARGE_FILE_WARN_BYTES = 20 * 1024 * 1024;

type ViewerStatus = 'idle' | 'loading' | 'ready' | 'legacy-doc' | 'error';

const LEVEL_STYLES = [
  'font-semibold text-[var(--docx-heading)]',
  'font-medium text-[var(--docx-text)]',
  'text-[var(--docx-text)] opacity-90',
  'text-[var(--docx-muted)]',
];

export const DocxViewer: React.FC<DocxViewerProps> = ({
  fileName,
  filePath,
  binaryData,
  loadBinary,
  theme = 'light',
  initialScrollTop = 0,
  onScrollChange,
  onStatsChange,
  onHeadingsChange,
  onExtractMarkdown,
  toolbarRightSlot,
  className = '',
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const styleRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const cachedBytesRef = useRef<Uint8Array | null>(null);
  const initialScrollAppliedRef = useRef(false);

  const [status, setStatus] = useState<ViewerStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [fileSize, setFileSize] = useState<number>(0);
  const [scale, setScale] = useState<number>(1);
  const [layoutMode, setLayoutMode] = useState<DocxLayoutMode>('wide');
  const [headings, setHeadings] = useState<DocxHeadingItem[]>([]);
  const [outlineOpen, setOutlineOpen] = useState<boolean>(true);
  const [outlineFilter, setOutlineFilter] = useState<string>('');
  const [activeHeadingIdx, setActiveHeadingIdx] = useState<number>(0);
  const [stats, setStats] = useState<DocxDocumentStats>({ words: 0, chars: 0, readTime: 0, sectionCount: 0 });
  const [paperTone, setPaperTone] = useState<DocxPaperTone>('paper');
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [reloadSeq, setReloadSeq] = useState<number>(0);
  const [lightboxState, setLightboxState] = useState<{
    images: DocxPreviewImageItem[];
    index: number;
  } | null>(null);

  // 页内只读查找状态
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [matchCount, setMatchCount] = useState<number>(0);
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(-1);
  const matchElsRef = useRef<HTMLElement[]>([]);

  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;
  const onHeadingsChangeRef = useRef(onHeadingsChange);
  onHeadingsChangeRef.current = onHeadingsChange;
  const onScrollChangeRef = useRef(onScrollChange);
  onScrollChangeRef.current = onScrollChange;

  const baseTitle = useMemo(() => fileName.replace(/\.docx?$/i, '') || '未命名文档', [fileName]);

  const filteredHeadings = useMemo(() => {
    const q = outlineFilter.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter((h) => h.text.toLowerCase().includes(q));
  }, [headings, outlineFilter]);

  // 当切换文档源文件时清空内存字节缓存
  useEffect(() => {
    cachedBytesRef.current = null;
  }, [binaryData, filePath, reloadSeq]);

  // 加载与渲染 .docx 二进制内容
  useEffect(() => {
    let cancelled = false;
    initialScrollAppliedRef.current = false;

    const run = async () => {
      setStatus('loading');
      setErrorMessage('');
      setHeadings([]);
      setMatchCount(0);
      setActiveMatchIdx(-1);
      matchElsRef.current = [];

      if (hostRef.current) hostRef.current.innerHTML = '';
      if (styleRef.current) styleRef.current.innerHTML = '';

      if (/\.doc$/i.test(fileName.trim()) && !binaryData) {
        setStatus('legacy-doc');
        return;
      }

      try {
        let rawBytes: Uint8Array | null = cachedBytesRef.current;
        let knownSize = rawBytes?.byteLength || 0;

        if (!rawBytes) {
          if (binaryData) {
            rawBytes = normalizeBinaryData(binaryData);
            knownSize = rawBytes.byteLength;
          } else if (filePath && loadBinary) {
            const loaded = await loadBinary(filePath);
            if (cancelled) return;
            if (!loaded) {
              throw new Error('未能读取到 Word 文件内容');
            }
            if (loaded instanceof ArrayBuffer || loaded instanceof Uint8Array) {
              rawBytes = normalizeBinaryData(loaded);
              knownSize = rawBytes.byteLength;
            } else {
              rawBytes = normalizeBinaryData(loaded.data);
              knownSize = loaded.size ?? rawBytes.byteLength;
            }
          } else {
            throw new Error('缺少文件路径或二进制数据加载器');
          }
          cachedBytesRef.current = rawBytes;
        }

        if (cancelled) return;
        setFileSize(knownSize);

        if (detectLegacyDocSignature(fileName, rawBytes)) {
          setStatus('legacy-doc');
          return;
        }

        if (!isSupportedDocxBytes(rawBytes)) {
          throw new Error('文件头不是有效的 .docx (OOXML ZIP) 结构，可能已损坏或格式不受支持。');
        }

        const bodyEl = hostRef.current;
        const styleEl = styleRef.current;
        if (!bodyEl || !styleEl) return;

        const isWide = layoutMode === 'wide';
        const [xmlHints] = await Promise.all([
          extractXmlOutlineHints(rawBytes),
          renderAsync(rawBytes, bodyEl, styleEl, {
            className: 'docx',
            inWrapper: true,
            ignoreWidth: isWide,
            ignoreHeight: isWide,
            ignoreFonts: false,
            breakPages: !isWide,
            renderHeaders: true,
            renderFooters: true,
            renderFootnotes: true,
            renderEndnotes: true,
            useBase64URL: true,
          }),
        ]);

        if (cancelled) return;

        const sectionCount = bodyEl.querySelectorAll('section.docx').length;
        const extractedHeadings = buildDocxOutline(bodyEl, xmlHints);
        const computedStats = computeDocxStats(bodyEl.innerText || bodyEl.textContent || '', sectionCount);

        setHeadings(extractedHeadings);
        setActiveHeadingIdx(0);
        setStats(computedStats);
        onHeadingsChangeRef.current?.(extractedHeadings);
        onStatsChangeRef.current?.(computedStats);
        setStatus('ready');

        requestAnimationFrame(() => {
          if (cancelled || initialScrollAppliedRef.current) return;
          if (stageRef.current && initialScrollTop > 0) {
            stageRef.current.scrollTop = initialScrollTop;
          }
          initialScrollAppliedRef.current = true;
        });
      } catch (err: any) {
        if (cancelled) return;
        setErrorMessage(err?.message || '解析 Word 文档失败');
        setStatus('error');
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [binaryData, fileName, filePath, initialScrollTop, layoutMode, loadBinary, reloadSeq]);

  // 触发页内搜索高亮
  useEffect(() => {
    const bodyEl = hostRef.current;
    if (!bodyEl || status !== 'ready') return;

    if (!findOpen || !findQuery.trim()) {
      clearDocxSearchHighlights(bodyEl);
      matchElsRef.current = [];
      setMatchCount(0);
      setActiveMatchIdx(-1);
      return;
    }

    const hits = highlightDocxSearchMatches(bodyEl, findQuery);
    matchElsRef.current = hits;
    setMatchCount(hits.length);
    if (hits.length > 0) {
      setActiveMatchIdx(0);
      hits[0].classList.add('mf-docx-search-hit--active');
      hits[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      setActiveMatchIdx(-1);
    }
  }, [findOpen, findQuery, status]);

  // 键盘快捷键（Ctrl+F 打开查找，Esc 关闭查找）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      } else if (e.key === 'Escape' && findOpen) {
        e.preventDefault();
        setFindOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [findOpen]);

  const stepMatch = useCallback(
    (delta: number) => {
      const hits = matchElsRef.current;
      if (hits.length === 0) return;
      if (activeMatchIdx >= 0 && hits[activeMatchIdx]) {
        hits[activeMatchIdx].classList.remove('mf-docx-search-hit--active');
      }
      const nextIdx = (activeMatchIdx + delta + hits.length) % hits.length;
      setActiveMatchIdx(nextIdx);
      const target = hits[nextIdx];
      if (target) {
        target.classList.add('mf-docx-search-hit--active');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    [activeMatchIdx]
  );

  const handleFitWidth = useCallback(() => {
    const stageEl = stageRef.current;
    const sectionEl = hostRef.current?.querySelector<HTMLElement>('section.docx');
    if (!stageEl || !sectionEl) {
      setScale(1);
      return;
    }
    const availableWidth = Math.max(320, stageEl.clientWidth - 64);
    const naturalWidth = Math.max(200, sectionEl.offsetWidth || 794);
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((availableWidth / naturalWidth) * 20) / 20));
    setScale(next);
  }, []);

  const handleJumpToHeading = useCallback((headingIdx: number) => {
    setActiveHeadingIdx(headingIdx);
    const target = hostRef.current?.querySelector<HTMLElement>(`[data-mf-docx-heading="${headingIdx}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleStageScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const stageEl = e.currentTarget;
      onScrollChangeRef.current?.(stageEl.scrollTop);
      if (headings.length === 0 || !hostRef.current) return;

      const stageTop = stageEl.getBoundingClientRect().top;
      const headingNodes = hostRef.current.querySelectorAll<HTMLElement>('[data-mf-docx-heading]');
      let currentIdx = 0;
      for (let i = 0; i < headingNodes.length; i++) {
        const rect = headingNodes[i].getBoundingClientRect();
        if (rect.top - stageTop <= 96) {
          currentIdx = Number(headingNodes[i].getAttribute('data-mf-docx-heading') || i);
        } else {
          break;
        }
      }
      setActiveHeadingIdx(currentIdx);
    },
    [headings.length]
  );

  const handleCopyAllText = useCallback(async () => {
    const text = (hostRef.current?.innerText || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1600);
    } catch (err) {
      console.error('Copy docx plain text failed:', err);
    }
  }, []);

  const handleExtractToMarkdown = useCallback(() => {
    if (!hostRef.current || !onExtractMarkdown) return;
    const md = extractDocxMarkdown(hostRef.current, baseTitle);
    onExtractMarkdown(md, baseTitle);
  }, [baseTitle, onExtractMarkdown]);

  const handleHostClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!hostRef.current) return;
    const selectionText = window.getSelection?.()?.toString();
    if (selectionText && selectionText.trim().length > 0) return;

    const targetEl = e.target as Element | null;
    const visualEl = targetEl?.closest?.('img, svg');
    if (!visualEl || !hostRef.current.contains(visualEl)) return;

    const anchor = visualEl.closest('a[href]');
    if (anchor && (e.ctrlKey || e.metaKey)) return;

    const { images, activeIndex } = extractPreviewImages(hostRef.current, visualEl);
    if (images.length === 0) return;

    e.preventDefault();
    e.stopPropagation();
    setLightboxState({ images, index: activeIndex });
  }, []);

  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      className={`mf-docx-viewer ${layoutMode === 'wide' ? 'mf-docx-layout-wide' : 'mf-docx-layout-page'} ${
        theme === 'dark' && paperTone === 'eye-care' ? 'mf-docx-eyecare' : ''
      } ${className}`}
      data-testid="docx-viewer"
    >
      {/* 顶部只读工具栏 */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-1.5 border-b text-xs shrink-0 select-none flex-wrap"
        style={{
          backgroundColor: 'var(--docx-toolbar-bg)',
          borderColor: 'var(--docx-border)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 shrink-0">
            <Eye className="w-3 h-3" />
            <span>Word 只读预览</span>
          </span>
          <span className="font-medium truncate max-w-[260px]" title={filePath || fileName}>
            {fileName}
          </span>
          {fileSize > 0 && (
            <span className="text-[11px] font-mono text-[var(--docx-muted)] shrink-0">
              {formatByteSize(fileSize)}
            </span>
          )}
          {stats.sectionCount > 0 && (
            <span className="hidden md:inline text-[11px] text-[var(--docx-muted)] shrink-0">
              · {stats.sectionCount} 节
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {status === 'ready' && (
            <>
              <button
                type="button"
                onClick={() => setOutlineOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded transition-colors cursor-pointer ${
                  outlineOpen
                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] hover:text-[var(--docx-text)]'
                }`}
                title="显示/隐藏 Word 文档大纲栏"
              >
                <ListTree className="w-3.5 h-3.5" />
                <span>大纲{headings.length > 0 ? ` (${headings.length})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLayoutMode((prev) => (prev === 'wide' ? 'page' : 'wide'));
                  setScale(1);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded transition-colors cursor-pointer ${
                  layoutMode === 'wide'
                    ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                    : 'hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] hover:text-[var(--docx-text)]'
                }`}
                title={layoutMode === 'wide' ? '当前为宽屏居中排版（点击切换 A4 原版页宽）' : '当前为 A4 原版页宽（点击切换宽屏居中排版）'}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>{layoutMode === 'wide' ? '宽屏居中' : '原版页宽'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFindOpen((prev) => !prev);
                  requestAnimationFrame(() => searchInputRef.current?.focus());
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded transition-colors cursor-pointer ${
                  findOpen
                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                    : 'hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] hover:text-[var(--docx-text)]'
                }`}
                title="页内查找 (Ctrl+F)"
              >
                <Search className="w-3.5 h-3.5" />
                <span>查找</span>
              </button>

              <div className="h-3.5 w-px bg-[var(--docx-border)] mx-0.5" />

              {/* 缩放控件 */}
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(ZOOM_MIN, Math.round((s - ZOOM_STEP) * 100) / 100))}
                disabled={scale <= ZOOM_MIN}
                className="p-1 rounded hover:bg-[var(--docx-hover)] disabled:opacity-40 text-[var(--docx-muted)] hover:text-[var(--docx-text)] cursor-pointer"
                title="缩小"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setScale(1)}
                className="px-1.5 py-0.5 rounded hover:bg-[var(--docx-hover)] font-mono text-[11px] min-w-[44px] text-center cursor-pointer"
                title="重置为 100%"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(ZOOM_MAX, Math.round((s + ZOOM_STEP) * 100) / 100))}
                disabled={scale >= ZOOM_MAX}
                className="p-1 rounded hover:bg-[var(--docx-hover)] disabled:opacity-40 text-[var(--docx-muted)] hover:text-[var(--docx-text)] cursor-pointer"
                title="放大"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleFitWidth}
                className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] hover:text-[var(--docx-text)] cursor-pointer"
                title="按当前窗口宽度自适应缩放"
              >
                <Maximize2 className="w-3 h-3" />
                <span className="hidden sm:inline">适应宽度</span>
              </button>

              {theme === 'dark' && (
                <>
                  <div className="h-3.5 w-px bg-[var(--docx-border)] mx-0.5" />
                  <button
                    type="button"
                    onClick={() => setPaperTone((prev) => (prev === 'paper' ? 'eye-care' : 'paper'))}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] hover:text-[var(--docx-text)] cursor-pointer"
                    title="切换原版白纸 / 夜间护眼纸张"
                  >
                    {paperTone === 'eye-care' ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-400" />
                        <span>白纸</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5 text-sky-400" />
                        <span>护眼</span>
                      </>
                    )}
                  </button>
                </>
              )}

              <div className="h-3.5 w-px bg-[var(--docx-border)] mx-0.5" />

              <button
                type="button"
                onClick={handleCopyAllText}
                className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] hover:text-[var(--docx-text)] cursor-pointer"
                title="复制文档纯文本内容"
              >
                {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText ? '已复制' : '复制全文'}</span>
              </button>

              {onExtractMarkdown && (
                <button
                  type="button"
                  onClick={handleExtractToMarkdown}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/25 transition-colors cursor-pointer"
                  title="只读提取为一份新建 Markdown 副本（不修改原 .docx 文件）"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>提取为 Markdown</span>
                </button>
              )}
            </>
          )}

          {toolbarRightSlot && (
            <div
              className={`flex items-center shrink-0 ${
                status === 'ready' ? 'pl-1.5 ml-0.5 border-l border-[var(--docx-border)]' : ''
              }`}
            >
              {toolbarRightSlot}
            </div>
          )}
        </div>
      </div>

      {/* 主体区域：左侧内置 Word 独立大纲 + 右侧居中纸张渲染区 */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* 页内只读查找栏（挂载在主体容器内，避免工具栏换行时发生遮挡） */}
        {findOpen && status === 'ready' && (
          <div
            className="absolute top-3 right-6 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border shadow-xl backdrop-blur-md text-xs bg-white/95 dark:bg-zinc-900/95"
            style={{ borderColor: 'var(--docx-border-strong)' }}
          >
            <Search className="w-3.5 h-3.5 text-[var(--docx-muted)] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  stepMatch(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder="在 Word 文档中查找..."
              className="w-44 bg-transparent outline-none text-xs text-[var(--docx-text)]"
            />
            <span className="text-[11px] font-mono text-[var(--docx-muted)] min-w-[38px] text-right">
              {matchCount > 0 ? `${activeMatchIdx + 1}/${matchCount}` : '0/0'}
            </span>
            <button
              type="button"
              onClick={() => stepMatch(-1)}
              disabled={matchCount === 0}
              className="p-1 rounded hover:bg-[var(--docx-hover)] disabled:opacity-35 cursor-pointer"
              title="上一个匹配项 (Shift+Enter)"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => stepMatch(1)}
              disabled={matchCount === 0}
              className="p-1 rounded hover:bg-[var(--docx-hover)] disabled:opacity-35 cursor-pointer"
              title="下一个匹配项 (Enter)"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFindOpen(false)}
              className="p-1 rounded hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] cursor-pointer"
              title="关闭查找 (ESC)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {outlineOpen && (
          <aside
            data-testid="docx-outline-sidebar"
            className="w-64 shrink-0 border-r flex flex-col min-h-0 select-none text-xs"
            style={{
              backgroundColor: 'var(--docx-toolbar-bg)',
              borderColor: 'var(--docx-border)',
            }}
          >
            <div
              className="flex items-center justify-between px-3 py-2 border-b shrink-0"
              style={{ borderColor: 'var(--docx-border)' }}
            >
              <div className="flex items-center gap-1.5 font-semibold text-[var(--docx-heading)]">
                <ListTree className="w-3.5 h-3.5 text-blue-500" />
                <span>文档大纲</span>
                <span className="text-[11px] font-mono text-[var(--docx-muted)]">({headings.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setOutlineOpen(false)}
                className="p-1 rounded hover:bg-[var(--docx-hover)] text-[var(--docx-muted)] cursor-pointer"
                title="收起 Word 大纲栏"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>

            {headings.length > 6 && (
              <div className="px-2.5 py-2 border-b shrink-0" style={{ borderColor: 'var(--docx-border)' }}>
                <input
                  type="text"
                  value={outlineFilter}
                  onChange={(e) => setOutlineFilter(e.target.value)}
                  placeholder="筛选章节标题..."
                  className="w-full px-2 py-1 rounded border bg-transparent text-[11px] outline-none text-[var(--docx-text)]"
                  style={{ borderColor: 'var(--docx-border-strong)' }}
                />
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {status === 'loading' ? (
                <p className="text-[11px] text-[var(--docx-muted)] py-6 text-center">正在解析章节结构...</p>
              ) : filteredHeadings.length === 0 ? (
                <p className="text-[11px] text-[var(--docx-muted)] py-6 px-2 text-center leading-relaxed">
                  {headings.length === 0 ? '未在当前 Word 文档中检测到章节标题' : '没有匹配的章节标题'}
                </p>
              ) : (
                filteredHeadings.map((h) => {
                  const isActive = h.index === activeHeadingIdx;
                  const levelStyle = LEVEL_STYLES[Math.min(h.level - 1, LEVEL_STYLES.length - 1)];
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => handleJumpToHeading(h.index)}
                      className={`w-full text-left py-1.5 pr-2 rounded-md truncate cursor-pointer transition-colors border-l-2 ${
                        isActive
                          ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500'
                          : 'border-transparent hover:bg-[var(--docx-hover)]'
                      } ${levelStyle}`}
                      style={{ paddingLeft: `${(Math.min(h.level, 4) - 1) * 12 + 8}px` }}
                      title={h.text}
                    >
                      {h.text}
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        )}

        <div ref={stageRef} className="mf-docx-stage" onScroll={handleStageScroll}>
          {/* 加载态 */}
          {status === 'loading' && (
            <div className="m-auto flex flex-col items-center gap-3 py-20 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
              <div className="text-xs font-medium">正在解析 Word 文档排版...</div>
              {fileSize > LARGE_FILE_WARN_BYTES && (
                <div className="text-[11px] text-amber-600 dark:text-amber-400">
                  文件较大 ({formatByteSize(fileSize)})，正在解压缩插图与样式
                </div>
              )}
            </div>
          )}

          {/* 旧版 .doc 格式友好提示 */}
          {status === 'legacy-doc' && (
            <div
              className="mx-auto my-12 max-w-md rounded-2xl border p-6 text-center shadow-lg"
              style={{
                backgroundColor: 'var(--docx-card-bg)',
                borderColor: 'var(--docx-border)',
              }}
            >
              <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto mb-3">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-[var(--docx-heading)] mb-1.5">暂不支持旧版 .doc 二进制格式</h3>
              <p className="text-xs text-[var(--docx-muted)] leading-relaxed">
                当前查看器仅支持现代 OpenXML 格式（<code className="font-mono">.docx</code>）。请先使用 Microsoft Word 或 WPS 将该文件另存为{' '}
                <code className="font-mono">.docx</code> 后再打开查看。
              </p>
            </div>
          )}

          {/* 错误兜底卡片 */}
          {status === 'error' && (
            <div
              className="mx-auto my-12 max-w-md rounded-2xl border p-6 text-center shadow-lg"
              style={{
                backgroundColor: 'var(--docx-card-bg)',
                borderColor: 'var(--docx-border)',
              }}
            >
              <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center mx-auto mb-3">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold text-[var(--docx-heading)] mb-1.5">无法渲染该 Word 文档</h3>
              <p className="text-xs text-[var(--docx-muted)] leading-relaxed mb-4">{errorMessage}</p>
              <button
                type="button"
                onClick={() => setReloadSeq((n) => n + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重新加载</span>
              </button>
            </div>
          )}

          {/* docx-preview 渲染宿主容器（始终挂载以便 ref 就绪，非 ready 时隐藏） */}
          <div
            className="mf-docx-zoom-frame"
            style={{
              display: status === 'ready' ? 'block' : 'none',
              zoom: scale,
            } as React.CSSProperties}
          >
            <div ref={styleRef} />
            <div ref={hostRef} className="mf-docx-host" onClick={handleHostClick} />
          </div>
        </div>
      </div>

      {/* 极窄底部微提示栏 */}
      {status === 'ready' && stats.chars === 0 && (
        <div
          className="px-3 py-1 border-t text-[11px] flex items-center gap-1.5 text-[var(--docx-muted)]"
          style={{
            backgroundColor: 'var(--docx-toolbar-bg)',
            borderColor: 'var(--docx-border)',
          }}
        >
          <FileText className="w-3 h-3" />
          <span>提示：该文档正文文字较少或主要由图片/页眉对象构成（当前为只读模式）</span>
        </div>
      )}

      {lightboxState && (
        <DocxImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}
    </div>
  );
};
