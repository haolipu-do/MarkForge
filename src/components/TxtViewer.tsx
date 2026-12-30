/**
 * @file src/components/TxtViewer.tsx
 * @description 纯文本（.txt / .log）查看与安全编辑组件，默认启用只读保护并支持行号、自动换行、字号缩放、GBK/UTF-8 编码重解码、大文件分页及页内查找替换
 * @module 纯文本查看器模块
 */
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import {
  AlertTriangle,
  Braces,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FileCode2,
  ListOrdered,
  Lock,
  Minimize2,
  Minus,
  Plus,
  Search,
  Unlock,
  WrapText,
} from 'lucide-react';
import { EditorFindBar } from './EditorFindBar';
import { CloseButton } from './ui/CloseButton';
import { analyzeMarkdownContent, type MarkdownStats } from '../utils/markdownStats';
import { getDocumentBadgeLabel, isJsonFile } from '../utils/fileTypes';
import {
  minifyJson,
  parseAndFormatJson,
  tokenizeJsonLines,
  type JsonToken,
} from '../utils/jsonHighlight';

const LINES_PER_PAGE = 2000;
const AUTO_PAGE_THRESHOLD = 4000;
const MAX_FULL_EXPAND_LINES = 20000;
const MAX_JSON_EDIT_HIGHLIGHT_LINES = 12000;

function getJsonTokenClassName(tok: JsonToken): string | null {
  if (tok.type === 'whitespace' || tok.type === 'plain') return null;
  if (tok.type === 'bracket') {
    const idx = Math.max(0, tok.depth ?? 0) % 6;
    return `mf-json-bracket--${idx}`;
  }
  if (tok.type === 'key') {
    const idx = Math.max(0, (tok.depth ?? 1) - 1) % 6;
    return `mf-json-key--${idx}`;
  }
  return `mf-json-token--${tok.type}`;
}

function renderJsonTokens(tokens: JsonToken[]): React.ReactNode {
  return tokens.map((tok, idx) => {
    const cls = getJsonTokenClassName(tok);
    return cls ? (
      <span key={idx} className={cls}>
        {tok.text}
      </span>
    ) : (
      <React.Fragment key={idx}>{tok.text}</React.Fragment>
    );
  });
}

export interface TxtViewerProps {
  /** 当前标签页 ID */
  tabId: string;
  /** 文档文本正文 */
  value: string;
  /** 文件名（含扩展名） */
  fileName: string;
  /** 本地磁盘路径（未保存草稿时为空） */
  filePath?: string;
  /** 是否存在未保存改动 */
  isDirty?: boolean;
  /** 当前文本解码编码格式 */
  encoding?: 'utf-8' | 'gbk';
  /** 应用主题模式 */
  theme: 'light' | 'dark';
  /** 恢复的初始滚动位置 */
  initialScrollTop?: number;
  /** 滚动位置变化回调 */
  onScrollChange?: (scrollTop: number) => void;
  /** 词数与字符统计变化回调 */
  onStatsChange?: (stats: MarkdownStats) => void;
  /** 文本编辑变更回调 */
  onChange: (newValue: string) => void;
  /** 切换 UTF-8 / GBK 重新加载磁盘文本 */
  onReloadEncoding?: (encoding: 'utf-8' | 'gbk') => void;
  /** 将纯文本复制到未保存的 Markdown 新标签页 */
  onConvertToMarkdown?: () => void;
  /** 可选：注入工具栏最右侧的附加操作节点（如宿主禅模式退出按钮） */
  toolbarRightSlot?: React.ReactNode;
}

/**
 * 纯文本查看与轻编辑主组件。
 * 只读模式下使用纯 DOM 文本行 + CSS 计数器行号，确保 `EditorFindBar` 与文本复制不被行号文本污染。
 */
export const TxtViewer: React.FC<TxtViewerProps> = ({
  tabId,
  value,
  fileName,
  filePath,
  isDirty = false,
  encoding = 'utf-8',
  theme: _theme,
  initialScrollTop = 0,
  onScrollChange,
  onStatsChange,
  onChange,
  onReloadEncoding,
  onConvertToMarkdown,
  toolbarRightSlot,
}) => {
  const [readOnly, setReadOnly] = useState(() => Boolean(filePath && value.length > 0));
  const [showLineNumbers, setShowLineNumbers] = useState<boolean>(() => {
    return localStorage.getItem('markforge-txt-line-numbers') !== '0';
  });
  const [wordWrap, setWordWrap] = useState<boolean>(() => {
    return localStorage.getItem('markforge-txt-word-wrap') !== '0';
  });
  const [fontSize, setFontSize] = useState<number>(() => {
    const raw = Number(localStorage.getItem('markforge-txt-font-size'));
    return Number.isFinite(raw) && raw >= 12 && raw <= 22 ? raw : 14;
  });
  const [copied, setCopied] = useState(false);
  const [jsonRawView, setJsonRawView] = useState(false);
  const [forcePrettyLarge, setForcePrettyLarge] = useState(false);

  // 大文件分页状态
  const [currentPage, setCurrentPage] = useState(1);
  const [forceShowAll, setForceShowAll] = useState(false);

  // 只读模式查找浮窗（复用 EditorFindBar CSS Highlight）
  const [findOpen, setFindOpen] = useState(false);
  const [findFocusTrigger, setFindFocusTrigger] = useState(0);

  // 编辑模式查找与替换状态（直接操作 textarea 选区与正文）
  const [editFindOpen, setEditFindOpen] = useState(false);
  const [editShowReplace, setEditShowReplace] = useState(false);
  const [editQuery, setEditQuery] = useState('');
  const [editReplace, setEditReplace] = useState('');
  const [editCaseSensitive, setEditCaseSensitive] = useState(false);
  const [editMatchIndex, setEditMatchIndex] = useState(0);

  const viewerScrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editBackdropRef = useRef<HTMLDivElement>(null);
  const editFindInputRef = useRef<HTMLInputElement>(null);
  const restoredTabRef = useRef<string | null>(null);

  const isJson = isJsonFile(filePath || fileName);
  const badgeLabel = getDocumentBadgeLabel(filePath || fileName);

  const jsonAnalysis = useMemo(() => {
    if (!isJson) return null;
    return parseAndFormatJson(value, { force: forcePrettyLarge });
  }, [isJson, value, forcePrettyLarge]);

  const displayValue = useMemo(() => {
    if (
      isJson &&
      readOnly &&
      !jsonRawView &&
      jsonAnalysis &&
      jsonAnalysis.isValid &&
      !jsonAnalysis.skippedAutoFormat
    ) {
      return jsonAnalysis.formatted;
    }
    return value;
  }, [isJson, readOnly, jsonRawView, jsonAnalysis, value]);

  const lines = useMemo(() => (displayValue === '' ? [''] : displayValue.split(/\r?\n/)), [displayValue]);
  const lineCount = displayValue === '' ? 0 : lines.length;
  const lineHeightPx = Math.round(fontSize * 1.65);

  const shouldUseJsonEditOverlay =
    isJson && !readOnly && lines.length <= MAX_JSON_EDIT_HIGHLIGHT_LINES;

  const tokenizedJsonLines = useMemo(() => {
    if (!isJson) return null;
    if (!readOnly && lines.length > MAX_JSON_EDIT_HIGHLIGHT_LINES) return null;
    return tokenizeJsonLines(lines);
  }, [isJson, readOnly, lines]);

  // 保持编辑态彩色背景层与透明 textarea 滚动严格同步
  useLayoutEffect(() => {
    if (!shouldUseJsonEditOverlay) return;
    const ta = textareaRef.current;
    const backdrop = editBackdropRef.current;
    if (!ta || !backdrop) return;
    backdrop.scrollTop = ta.scrollTop;
    backdrop.scrollLeft = ta.scrollLeft;
  }, [shouldUseJsonEditOverlay, value, wordWrap, fontSize, showLineNumbers]);

  const shouldAutoPage = readOnly && !forceShowAll && lines.length > AUTO_PAGE_THRESHOLD;
  const totalPages = shouldAutoPage ? Math.max(1, Math.ceil(lines.length / LINES_PER_PAGE)) : 1;
  const safePage = Math.min(currentPage, totalPages);

  const visibleLines = useMemo(() => {
    if (!shouldAutoPage) return lines;
    const start = (safePage - 1) * LINES_PER_PAGE;
    return lines.slice(start, start + LINES_PER_PAGE);
  }, [lines, shouldAutoPage, safePage]);

  const startLineOffset = shouldAutoPage ? (safePage - 1) * LINES_PER_PAGE : 0;

  // 同步底部状态栏文档统计信息
  useEffect(() => {
    const delay = value.length > 50000 ? 150 : 20;
    const timer = setTimeout(() => {
      const { stats } = analyzeMarkdownContent(value);
      onStatsChange?.(stats);
    }, delay);
    return () => clearTimeout(timer);
  }, [value, onStatsChange]);

  // 初次进入该标签页时恢复滚动位置
  useEffect(() => {
    if (restoredTabRef.current === tabId) return;
    restoredTabRef.current = tabId;
    const target = readOnly ? viewerScrollRef.current : textareaRef.current;
    if (target && initialScrollTop > 0) {
      requestAnimationFrame(() => {
        target.scrollTop = initialScrollTop;
      });
    }
  }, [tabId, readOnly, initialScrollTop]);

  // 持久化阅读偏好设置
  const toggleLineNumbers = useCallback(() => {
    setShowLineNumbers(prev => {
      const next = !prev;
      localStorage.setItem('markforge-txt-line-numbers', next ? '1' : '0');
      return next;
    });
  }, []);

  const toggleWordWrap = useCallback(() => {
    setWordWrap(prev => {
      const next = !prev;
      localStorage.setItem('markforge-txt-word-wrap', next ? '1' : '0');
      return next;
    });
  }, []);

  const updateFontSize = useCallback((delta: number) => {
    setFontSize(prev => {
      const next = Math.min(22, Math.max(12, prev + delta));
      localStorage.setItem('markforge-txt-font-size', String(next));
      return next;
    });
  }, []);

  // 编辑模式下的匹配位置计算
  const editMatches = useMemo(() => {
    if (!editFindOpen || !editQuery) return [] as Array<{ start: number; end: number }>;
    const source = editCaseSensitive ? value : value.toLowerCase();
    const needle = editCaseSensitive ? editQuery : editQuery.toLowerCase();
    const result: Array<{ start: number; end: number }> = [];
    let pos = 0;
    while (pos <= source.length - needle.length) {
      const idx = source.indexOf(needle, pos);
      if (idx === -1) break;
      result.push({ start: idx, end: idx + needle.length });
      pos = idx + Math.max(1, needle.length);
      if (result.length >= 5000) break;
    }
    return result;
  }, [editFindOpen, editQuery, editCaseSensitive, value]);

  const selectEditMatch = useCallback(
    (index: number) => {
      if (editMatches.length === 0 || !textareaRef.current) return;
      const wrapped = ((index % editMatches.length) + editMatches.length) % editMatches.length;
      setEditMatchIndex(wrapped);
      const match = editMatches[wrapped];
      const ta = textareaRef.current;
      ta.focus();
      ta.setSelectionRange(match.start, match.end);
      // 估算行位置将命中行滚动至视区中央附近
      const linesBefore = value.slice(0, match.start).split('\n').length - 1;
      const approxLineHeight = fontSize * 1.65;
      const targetTop = Math.max(0, linesBefore * approxLineHeight - ta.clientHeight / 2);
      ta.scrollTo({ top: targetTop, behavior: 'smooth' });
    },
    [editMatches, value, fontSize]
  );

  const handleEditReplaceOne = useCallback(() => {
    if (editMatches.length === 0) return;
    const idx = Math.min(editMatchIndex, editMatches.length - 1);
    const match = editMatches[idx];
    const nextValue = value.slice(0, match.start) + editReplace + value.slice(match.end);
    onChange(nextValue);
  }, [editMatches, editMatchIndex, value, editReplace, onChange]);

  const handleEditReplaceAll = useCallback(() => {
    if (!editQuery || editMatches.length === 0) return;
    const escaped = editQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, editCaseSensitive ? 'g' : 'gi');
    const nextValue = value.replace(regex, editReplace);
    if (nextValue !== value) {
      onChange(nextValue);
    }
  }, [editQuery, editMatches.length, editCaseSensitive, value, editReplace, onChange]);

  // 接管 TXT 模式下的 Ctrl+F / Ctrl+H 查找替换快捷键
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'f' && !e.shiftKey) {
        e.preventDefault();
        if (readOnly) {
          setFindOpen(true);
          setFindFocusTrigger(c => c + 1);
        } else {
          setEditFindOpen(true);
          setEditShowReplace(false);
          setTimeout(() => editFindInputRef.current?.focus(), 20);
        }
      } else if (key === 'h' && !e.shiftKey) {
        e.preventDefault();
        if (readOnly) {
          if (isJson && !jsonRawView && jsonAnalysis?.isValid && jsonAnalysis.wasFormatted) {
            onChange(jsonAnalysis.formatted);
          }
          setReadOnly(false);
          setFindOpen(false);
          setEditFindOpen(true);
          setEditShowReplace(true);
          setTimeout(() => editFindInputRef.current?.focus(), 40);
        } else {
          setEditFindOpen(true);
          setEditShowReplace(true);
          setTimeout(() => editFindInputRef.current?.focus(), 20);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [readOnly, isJson, jsonRawView, jsonAnalysis, onChange]);

  const handleToggleMode = useCallback(() => {
    setReadOnly(prev => {
      const next = !prev;
      if (prev && isJson && !jsonRawView && jsonAnalysis?.isValid && jsonAnalysis.wasFormatted) {
        // 解锁编辑时若当前处于展示态自动美化视图，将美化内容带入编辑区
        onChange(jsonAnalysis.formatted);
      }
      setFindOpen(false);
      setEditFindOpen(false);
      return next;
    });
  }, [isJson, jsonRawView, jsonAnalysis, onChange]);

  const handleFormatJson = useCallback(() => {
    if (!isJson) return;
    setForcePrettyLarge(true);
    setJsonRawView(false);
    const res = parseAndFormatJson(value, { force: true });
    if (res.isValid && res.formatted !== value.replace(/\r\n/g, '\n')) {
      onChange(res.formatted);
    } else if (res.isValid && res.formatted !== value) {
      onChange(res.formatted);
    }
  }, [isJson, value, onChange]);

  const handleMinifyJson = useCallback(() => {
    if (!isJson) return;
    const res = minifyJson(value);
    if (res.isValid) {
      setJsonRawView(true);
      onChange(res.minified);
    }
  }, [isJson, value, onChange]);

  const handleJumpToJsonErrorLine = useCallback(() => {
    if (!jsonAnalysis?.errorLine) return;
    const targetLine = jsonAnalysis.errorLine;
    if (readOnly) {
      if (shouldAutoPage) {
        const targetPage = Math.max(1, Math.min(totalPages, Math.ceil(targetLine / LINES_PER_PAGE)));
        setCurrentPage(targetPage);
      }
      requestAnimationFrame(() => {
        const container = viewerScrollRef.current;
        if (!container) return;
        const lineInPage = shouldAutoPage ? (targetLine - 1) % LINES_PER_PAGE : targetLine - 1;
        const approxLineHeight = fontSize * 1.65;
        container.scrollTo({
          top: Math.max(0, lineInPage * approxLineHeight - container.clientHeight / 3),
          behavior: 'smooth',
        });
      });
    } else if (textareaRef.current) {
      const ta = textareaRef.current;
      const approxLineHeight = fontSize * 1.65;
      ta.focus();
      ta.scrollTo({
        top: Math.max(0, (targetLine - 1) * approxLineHeight - ta.clientHeight / 3),
        behavior: 'smooth',
      });
    }
  }, [jsonAnalysis?.errorLine, readOnly, shouldAutoPage, totalPages, fontSize]);

  const handleCopyAll = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(displayValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // 忽略剪贴板写入拒绝异常
    }
  }, [displayValue]);

  const scrollThrottleRef = useRef<number | null>(null);
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLElement>) => {
      if (!onScrollChange) return;
      const top = e.currentTarget.scrollTop;
      if (scrollThrottleRef.current !== null) return;
      scrollThrottleRef.current = window.setTimeout(() => {
        scrollThrottleRef.current = null;
        onScrollChange(top);
      }, 150);
    },
    [onScrollChange]
  );

  useEffect(() => {
    return () => {
      if (scrollThrottleRef.current !== null) {
        clearTimeout(scrollThrottleRef.current);
      }
    };
  }, []);

  const nextEncoding: 'utf-8' | 'gbk' = encoding === 'gbk' ? 'utf-8' : 'gbk';

  return (
    <div className="relative flex flex-col w-full h-full bg-[var(--bg-canvas)] text-[var(--text-primary)] select-text">
      {/* 顶部纯文本 / JSON 工具栏 */}
      <div className="h-10 shrink-0 px-3 flex items-center gap-2 bg-[var(--bg-toolbar)] border-b border-[var(--border-subtle)] text-xs select-none">
        <div className="flex-1 min-w-0 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 shrink-0">
          {isJson ? (
            <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
              JSON 高亮
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
              {badgeLabel} 纯文本
            </span>
          )}

          <button
            type="button"
            onClick={handleToggleMode}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border transition-colors font-medium ${
              readOnly
                ? 'bg-[var(--bg-hover)]/70 border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                : 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-300'
            }`}
            title={readOnly ? '当前为安全只读模式，点击解锁直接编辑' : '切换回安全只读查看模式'}
          >
            {readOnly ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>{readOnly ? '只读查看 · 解锁编辑' : '编辑中 · 锁定只读'}</span>
          </button>

          {isJson && jsonAnalysis && (
            jsonAnalysis.isValid ? (
              jsonAnalysis.skippedAutoFormat ? (
                <button
                  type="button"
                  onClick={() => setForcePrettyLarge(true)}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-300 text-[11px] hover:bg-amber-500/25 transition-colors"
                  title="文件超过 5MB，已跳过冷启动自动格式化，点击立即美化"
                >
                  <Braces className="w-3 h-3" />
                  <span>大文件未自动格式化 · 点击美化</span>
                </button>
              ) : (
                <span
                  className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/25 text-emerald-600 dark:text-emerald-300 text-[11px]"
                  title={
                    readOnly && jsonAnalysis.wasFormatted && !jsonRawView
                      ? '已为你自动美化并高亮展示（未修改原文件）'
                      : 'JSON 语法校验通过'
                  }
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>
                    {readOnly && jsonAnalysis.wasFormatted && !jsonRawView ? '已自动美化' : 'JSON 有效'}
                  </span>
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={handleJumpToJsonErrorLine}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-600 dark:text-rose-300 text-[11px] hover:bg-rose-500/25 transition-colors cursor-pointer"
                title={jsonAnalysis.errorMessage || 'JSON 语法错误'}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>
                  语法错误
                  {jsonAnalysis.errorLine
                    ? ` L${jsonAnalysis.errorLine}${jsonAnalysis.errorColumn ? `:${jsonAnalysis.errorColumn}` : ''}`
                    : ''}
                </span>
              </button>
            )
          )}

          <span className="text-[11px] text-[var(--text-muted)] tabular-nums pl-1">
            共 {lineCount.toLocaleString()} 行
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isJson && (
            <>
              {readOnly && jsonAnalysis?.isValid && jsonAnalysis.wasFormatted && (
                <button
                  type="button"
                  onClick={() => setJsonRawView(v => !v)}
                  className={`px-2 py-1 rounded-md border text-[11px] transition-colors ${
                    jsonRawView
                      ? 'bg-[var(--bg-active)] border-[var(--border-strong)] text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                  title={jsonRawView ? '当前查看原文件文本，点击切换回美化视图' : '查看磁盘原始文本'}
                >
                  {jsonRawView ? '看美化' : '看原文'}
                </button>
              )}

              <button
                type="button"
                disabled={!jsonAnalysis?.isValid}
                onClick={handleFormatJson}
                className="flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-cyan-500/10 hover:text-cyan-600 dark:hover:text-cyan-300 hover:border-cyan-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title={
                  readOnly && jsonAnalysis?.wasFormatted
                    ? '将当前美化格式写入文件并保存'
                    : '按 2 空格缩进格式化 JSON'
                }
              >
                <Braces className="w-3.5 h-3.5" />
                <span>{readOnly && jsonAnalysis?.wasFormatted ? '格式化写回' : '格式化'}</span>
              </button>

              <button
                type="button"
                disabled={!jsonAnalysis?.isValid}
                onClick={handleMinifyJson}
                className="flex items-center gap-1 px-2 py-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title="压缩为紧凑单行 JSON"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>压缩</span>
              </button>
            </>
          )}
          {(readOnly || isJson) && (
            <button
              type="button"
              onClick={toggleLineNumbers}
              className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
                showLineNumbers
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title="显示/隐藏行号"
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>行号</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleWordWrap}
            className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
              wordWrap
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            title="切换自动换行"
          >
            <WrapText className="w-3.5 h-3.5" />
            <span>换行</span>
          </button>

          {/* 字号微调 */}
          <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 overflow-hidden">
            <button
              type="button"
              onClick={() => updateFontSize(-1)}
              className="px-1.5 py-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              title="缩小字号"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-1.5 text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
              {fontSize}px
            </span>
            <button
              type="button"
              onClick={() => updateFontSize(1)}
              className="px-1.5 py-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              title="放大字号"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* 编码切换（仅磁盘文件且无未保存改动时可一键重解码） */}
          {filePath && onReloadEncoding && (
            <button
              type="button"
              disabled={isDirty}
              onClick={() => onReloadEncoding(nextEncoding)}
              className={`px-2 py-1 rounded-md border font-mono text-[11px] transition-colors ${
                isDirty
                  ? 'opacity-45 cursor-not-allowed border-[var(--border-subtle)] text-[var(--text-muted)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
              title={
                isDirty
                  ? '当前有未保存修改，请先保存后再切换解码格式'
                  : `当前 ${encoding.toUpperCase()}，点击按 ${nextEncoding.toUpperCase()} 重新读取（解决乱码）`
              }
            >
              {encoding.toUpperCase()}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (readOnly) {
                setFindOpen(true);
                setFindFocusTrigger(c => c + 1);
              } else {
                setEditFindOpen(true);
                setTimeout(() => editFindInputRef.current?.focus(), 20);
              }
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            title="页内查找 (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5" />
            <span>查找</span>
          </button>

          <button
            type="button"
            onClick={handleCopyAll}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            title="复制全部文本"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '已复制' : '复制'}</span>
          </button>

          {onConvertToMarkdown && (
            <button
              type="button"
              onClick={onConvertToMarkdown}
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-300 hover:border-sky-500/30 transition-colors"
              title="将当前内容复制为新的 .md 标签页进行排版（不改动原文件）"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              <span>转为 MD</span>
            </button>
          )}
        </div>
        </div>
        {toolbarRightSlot && (
          <div className="flex items-center shrink-0 pl-2 border-l border-[var(--border-subtle)]">
            {toolbarRightSlot}
          </div>
        )}
      </div>

      {/* 超大纯文本分页提醒横幅 */}
      {shouldAutoPage && (
        <div className="shrink-0 px-4 py-1.5 flex items-center justify-between gap-3 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 select-none">
          <span>
            大文件分段浏览（第 {startLineOffset + 1} - {startLineOffset + visibleLines.length} 行，共{' '}
            {lines.length.toLocaleString()} 行）
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => {
                setCurrentPage(p => Math.max(1, p - 1));
                viewerScrollRef.current?.scrollTo({ top: 0 });
              }}
              className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-subtle)] disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              上一页
            </button>
            <span className="font-mono tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => {
                setCurrentPage(p => Math.min(totalPages, p + 1));
                viewerScrollRef.current?.scrollTo({ top: 0 });
              }}
              className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-subtle)] disabled:opacity-40"
            >
              下一页
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            {lines.length <= MAX_FULL_EXPAND_LINES && (
              <button
                type="button"
                onClick={() => setForceShowAll(true)}
                className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 transition-colors"
              >
                全部展开
              </button>
            )}
          </div>
        </div>
      )}

      {/* 只读模式：复用全局 EditorFindBar 的 CSS Highlight 查找 */}
      {readOnly && (
        <EditorFindBar
          isOpen={findOpen}
          onClose={() => setFindOpen(false)}
          showReplaceInitially={false}
          focusTrigger={findFocusTrigger}
          contentVersion={`${displayValue.length}-${safePage}-${forceShowAll ? 1 : 0}-${jsonRawView ? 1 : 0}`}
          getEditorContainer={() => viewerScrollRef.current}
          onReplaceAll={() => 0}
          onSyncAfterReplace={() => {}}
        />
      )}

      {/* 编辑模式：内嵌查找与替换浮窗 */}
      {!readOnly && editFindOpen && (
        <div
          className="absolute top-12 right-6 z-40 flex items-start gap-1.5 p-2 rounded-xl bg-white/95 dark:bg-zinc-900/95 border border-[var(--border-strong)] shadow-2xl backdrop-blur-md text-xs"
          onMouseDown={e => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setEditShowReplace(prev => !prev)}
            className="mt-1 p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            title={editShowReplace ? '收起替换栏' : '展开替换栏'}
          >
            <ChevronRight className={`w-3.5 h-3.5 transition-transform ${editShowReplace ? 'rotate-90' : ''}`} />
          </button>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus-within:border-sky-500 transition-colors w-52">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                <input
                  ref={editFindInputRef}
                  type="text"
                  value={editQuery}
                  onChange={e => {
                    setEditQuery(e.target.value);
                    setEditMatchIndex(0);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      selectEditMatch(e.shiftKey ? editMatchIndex - 1 : editMatchIndex + 1);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditFindOpen(false);
                    }
                  }}
                  placeholder="查找纯文本..."
                  className="w-full bg-transparent outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>

              <button
                type="button"
                onClick={() => setEditCaseSensitive(v => !v)}
                className={`px-1.5 py-1 rounded-md font-mono font-semibold border transition-colors ${
                  editCaseSensitive
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-500'
                    : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                }`}
                title="区分大小写"
              >
                Aa
              </button>

              <span className="min-w-[52px] text-center text-[11px] tabular-nums text-[var(--text-muted)]">
                {editQuery
                  ? editMatches.length > 0
                    ? `${(editMatchIndex % editMatches.length) + 1}/${editMatches.length}`
                    : '0/0'
                  : '—'}
              </span>

              <button
                type="button"
                disabled={editMatches.length === 0}
                onClick={() => selectEditMatch(editMatchIndex - 1)}
                className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] disabled:opacity-35"
                title="上一个"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={editMatches.length === 0}
                onClick={() => selectEditMatch(editMatchIndex + 1)}
                className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] disabled:opacity-35"
                title="下一个"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <CloseButton onClick={() => setEditFindOpen(false)} title="关闭查找" />
            </div>

            {editShowReplace && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={editReplace}
                  onChange={e => setEditReplace(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditFindOpen(false);
                    }
                  }}
                  placeholder="替换为..."
                  className="w-52 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-sky-500 outline-none text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="button"
                  disabled={editMatches.length === 0}
                  onClick={handleEditReplaceOne}
                  className="px-2 py-1 rounded-md bg-[var(--bg-hover)] hover:bg-[var(--bg-active)] text-[var(--text-secondary)] disabled:opacity-40"
                >
                  替换
                </button>
                <button
                  type="button"
                  disabled={editMatches.length === 0}
                  onClick={handleEditReplaceAll}
                  className="px-2 py-1 rounded-md bg-sky-600/85 hover:bg-sky-500 text-white disabled:opacity-40"
                >
                  全部替换
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 主内容视口：只读纯文本行视图 vs 编辑文本域 */}
      {readOnly ? (
        <div
          ref={viewerScrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-auto py-4 bg-[var(--bg-canvas)]"
        >
          <div
            className={`mf-txt-lines ${showLineNumbers ? 'mf-txt-lines--numbered' : ''} ${
              wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre w-max min-w-full'
            }`}
            style={{
              fontSize: `${fontSize}px`,
              counterReset: `txt-line ${startLineOffset}`,
            }}
          >
            {visibleLines.map((line, idx) => {
              const absLineIdx = startLineOffset + idx;
              const absLineNo = absLineIdx + 1;
              const isErrorLine = isJson && jsonAnalysis && !jsonAnalysis.isValid && jsonAnalysis.errorLine === absLineNo;
              const lineTokens = tokenizedJsonLines?.[absLineIdx];
              return (
                <div
                  key={absLineIdx}
                  className={`mf-txt-line ${isErrorLine ? 'mf-txt-line--error' : ''}`}
                >
                  {line.length === 0 ? (
                    <br />
                  ) : lineTokens ? (
                    renderJsonTokens(lineTokens)
                  ) : (
                    line
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : shouldUseJsonEditOverlay ? (
        <div className="mf-json-editor-stage">
          <div
            ref={editBackdropRef}
            aria-hidden="true"
            className={`mf-json-editor-backdrop mf-json-editor-metrics ${
              wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
            }`}
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
              padding: `16px 20px 16px ${showLineNumbers ? 68 : 16}px`,
            }}
          >
            <div className={`mf-json-editor-lines ${showLineNumbers ? 'mf-json-editor-lines--numbered' : ''}`}>
              {lines.map((line, idx) => {
                const isErrorLine = jsonAnalysis && !jsonAnalysis.isValid && jsonAnalysis.errorLine === idx + 1;
                const lineTokens = tokenizedJsonLines?.[idx];
                return (
                  <div
                    key={idx}
                    className={`mf-json-editor-line ${isErrorLine ? 'mf-txt-line--error' : ''}`}
                    style={{ minHeight: `${lineHeightPx}px` }}
                  >
                    {line.length === 0 ? (
                      <br />
                    ) : lineTokens ? (
                      renderJsonTokens(lineTokens)
                    ) : (
                      line
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <textarea
            ref={textareaRef}
            value={value}
            onChange={e => onChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Tab' && !e.shiftKey) {
                e.preventDefault();
                const ta = e.currentTarget;
                const start = ta.selectionStart;
                const end = ta.selectionEnd;
                const nextVal = value.slice(0, start) + '  ' + value.slice(end);
                onChange(nextVal);
                requestAnimationFrame(() => {
                  ta.selectionStart = start + 2;
                  ta.selectionEnd = start + 2;
                });
              }
            }}
            onScroll={e => {
              const ta = e.currentTarget;
              if (editBackdropRef.current) {
                editBackdropRef.current.scrollTop = ta.scrollTop;
                editBackdropRef.current.scrollLeft = ta.scrollLeft;
              }
              handleScroll(e);
            }}
            spellCheck={false}
            wrap={wordWrap ? 'soft' : 'off'}
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: `${lineHeightPx}px`,
              padding: `16px 20px 16px ${showLineNumbers ? 68 : 16}px`,
            }}
            className={`mf-json-editor-textarea mf-json-editor-metrics ${
              wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
            }`}
            placeholder="在此输入 JSON 内容..."
          />
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={e => onChange(e.target.value)}
          onKeyDown={e => {
            if (isJson && e.key === 'Tab' && !e.shiftKey) {
              e.preventDefault();
              const ta = e.currentTarget;
              const start = ta.selectionStart;
              const end = ta.selectionEnd;
              const nextVal = value.slice(0, start) + '  ' + value.slice(end);
              onChange(nextVal);
              requestAnimationFrame(() => {
                ta.selectionStart = start + 2;
                ta.selectionEnd = start + 2;
              });
            }
          }}
          onScroll={handleScroll}
          spellCheck={false}
          wrap={wordWrap ? 'soft' : 'off'}
          style={{ fontSize: `${fontSize}px` }}
          className="mf-txt-textarea flex-1 w-full h-full resize-none outline-none border-0 px-6 py-4 bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-auto"
          placeholder={isJson ? '在此输入 JSON 内容...' : '在此输入纯文本内容...'}
        />
      )}
    </div>
  );
};
