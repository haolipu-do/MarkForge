/**
 * @file src/components/EditorFindBar.tsx
 * @description 编辑器右上角内嵌式查找与替换浮窗，支持实时高亮计数、大小写敏感及单条/全部替换
 * @module 查找与替换模块
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, ChevronUp, ChevronDown, ChevronRight } from 'lucide-react';
import { CloseButton } from './ui/CloseButton';
import { buildSearchRegex, findRegexRanges, type SearchMatchOptions } from '../utils/searchRegex';

interface EditorFindBarProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  showReplaceInitially?: boolean;
  focusTrigger: number;
  contentVersion?: string;
  getEditorContainer: () => HTMLElement | null;
  onReplaceAll: (
    query: string,
    replacement: string,
    caseSensitive: boolean,
    options?: SearchMatchOptions
  ) => number;
  onSyncAfterReplace: () => void;
}

export const EditorFindBar: React.FC<EditorFindBarProps> = ({
  isOpen,
  onClose,
  initialQuery,
  showReplaceInitially = false,
  focusTrigger,
  contentVersion,
  getEditorContainer,
  onReplaceAll,
  onSyncAfterReplace,
}) => {
  const [query, setQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showReplace, setShowReplace] = useState(showReplaceInitially);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regexError, setRegexError] = useState<string | null>(null);
  const [matchCount, setMatchCount] = useState(0);
  const [activeIndex, setActiveIndex] = useState(-1);

  const findInputRef = useRef<HTMLInputElement>(null);
  const matchesRef = useRef<Range[]>([]);

  const clearHighlights = useCallback(() => {
    try {
      const cssHighlights = (typeof CSS !== 'undefined' && (CSS as any).highlights) || null;
      if (cssHighlights) {
        cssHighlights.delete('mf-find-match');
        cssHighlights.delete('mf-find-active');
      }
    } catch {
      // 若浏览器不支持 CSS Highlight API 则忽略
    }
  }, []);

  const applyHighlights = useCallback((ranges: Range[], currentIdx: number) => {
    try {
      const cssHighlights = (typeof CSS !== 'undefined' && (CSS as any).highlights) || null;
      const HighlightCtor = (window as any).Highlight;
      if (!cssHighlights || !HighlightCtor) return;

      cssHighlights.delete('mf-find-match');
      cssHighlights.delete('mf-find-active');

      if (ranges.length === 0) return;

      const others = ranges.filter((_, i) => i !== currentIdx);
      if (others.length > 0) {
        cssHighlights.set('mf-find-match', new HighlightCtor(...others));
      }
      if (currentIdx >= 0 && currentIdx < ranges.length) {
        cssHighlights.set('mf-find-active', new HighlightCtor(ranges[currentIdx]));
      }
    } catch {
      // 忽略高亮选区异常
    }
  }, []);

  const scrollRangeIntoView = useCallback(
    (range: Range) => {
      const activeReset = getEditorContainer();
      if (!activeReset) return;
      try {
        const rect = range.getBoundingClientRect();
        const resetRect = activeReset.getBoundingClientRect();
        if (rect.top < resetRect.top + 56 || rect.bottom > resetRect.bottom - 40) {
          const relativeTop = rect.top - resetRect.top + activeReset.scrollTop;
          activeReset.scrollTo({
            top: Math.max(0, relativeTop - activeReset.clientHeight / 2 + rect.height / 2),
            behavior: 'smooth',
          });
        }
      } catch {
        // 忽略已脱离文档的 Range
      }
    },
    [getEditorContainer]
  );

  const scanAndHighlight = useCallback(
    (preserveIndex = false, targetIndexOverride?: number) => {
      if (!isOpen || !query) {
        matchesRef.current = [];
        setMatchCount(0);
        setActiveIndex(-1);
        setRegexError(null);
        clearHighlights();
        return;
      }

      const activeReset = getEditorContainer();
      if (!activeReset) {
        matchesRef.current = [];
        setMatchCount(0);
        setActiveIndex(-1);
        clearHighlights();
        return;
      }

      const { regex, error } = buildSearchRegex(query, { caseSensitive, useRegex, wholeWord });
      if (error || !regex) {
        matchesRef.current = [];
        setMatchCount(0);
        setActiveIndex(-1);
        setRegexError(error || '正则语法错误');
        clearHighlights();
        return;
      }
      setRegexError(null);

      const ranges: Range[] = [];
      const lineElements = activeReset.querySelectorAll<HTMLElement>('.mf-txt-line');

      if (lineElements.length > 0) {
        // 纯文本/JSON 逐行视图：拼接整行多 span 文本，支持跨 Token 词法节点搜索
        for (let i = 0; i < lineElements.length; i++) {
          if (ranges.length >= 5000) break;
          const lineEl = lineElements[i];
          const textWalker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
          const segments: Array<{ node: Text; start: number; end: number }> = [];
          let fullText = '';

          while (textWalker.nextNode()) {
            const node = textWalker.currentNode as Text;
            const text = node.nodeValue || '';
            if (!text) continue;
            const start = fullText.length;
            fullText += text;
            segments.push({ node, start, end: fullText.length });
          }

          if (!fullText) continue;
          const hitRanges = findRegexRanges(fullText, regex, 5000 - ranges.length);
          let segCursor = 0;

          for (const hit of hitRanges) {
            while (segCursor < segments.length && segments[segCursor].end <= hit.start) {
              segCursor++;
            }
            if (segCursor >= segments.length) break;

            const startSeg = segments[segCursor];
            let endIdx = segCursor;
            while (endIdx < segments.length && segments[endIdx].start < hit.end) {
              if (segments[endIdx].end >= hit.end) break;
              endIdx++;
            }
            const endSeg = segments[Math.min(endIdx, segments.length - 1)];

            const r = document.createRange();
            r.setStart(startSeg.node, Math.max(0, hit.start - startSeg.start));
            r.setEnd(endSeg.node, Math.min(endSeg.node.length, hit.end - endSeg.start));
            if (r.getClientRects().length > 0) {
              ranges.push(r);
            }
            if (ranges.length >= 5000) break;
          }
        }
      } else {
        const walker = document.createTreeWalker(activeReset, NodeFilter.SHOW_TEXT);

        while (walker.nextNode()) {
          if (ranges.length >= 5000) break;
          const node = walker.currentNode as Text;
          const parent = node.parentElement;
          if (!parent) continue;

          // 跳过折叠/不可见的 Vditor 语法标记与隐藏容器
          if (parent.closest('.vditor-ir__marker') && parent.offsetWidth === 0 && parent.offsetHeight === 0) {
            continue;
          }

          const text = node.nodeValue || '';
          if (!text) continue;

          const hitRanges = findRegexRanges(text, regex, 5000 - ranges.length);
          for (const hit of hitRanges) {
            const r = document.createRange();
            r.setStart(node, hit.start);
            r.setEnd(node, hit.end);
            if (r.getClientRects().length > 0) {
              ranges.push(r);
            }
            if (ranges.length >= 5000) break;
          }
        }
      }

      matchesRef.current = ranges;
      setMatchCount(ranges.length);

      if (ranges.length === 0) {
        setActiveIndex(-1);
        clearHighlights();
        return;
      }

      let nextIdx = 0;
      if (typeof targetIndexOverride === 'number') {
        nextIdx = ((targetIndexOverride % ranges.length) + ranges.length) % ranges.length;
      } else if (preserveIndex && activeIndex >= 0) {
        nextIdx = Math.min(activeIndex, ranges.length - 1);
      }

      setActiveIndex(nextIdx);
      applyHighlights(ranges, nextIdx);
      scrollRangeIntoView(ranges[nextIdx]);
    },
    [isOpen, query, caseSensitive, useRegex, wholeWord, activeIndex, getEditorContainer, clearHighlights, applyHighlights, scrollRangeIntoView]
  );

  // 通过 Ctrl+F / Ctrl+H 触发时自动聚焦并预填选中关键词
  useEffect(() => {
    if (isOpen) {
      if (initialQuery) {
        setQuery(initialQuery);
      }
      setShowReplace(showReplaceInitially);
      setTimeout(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      }, 20);
    } else {
      clearHighlights();
      matchesRef.current = [];
      setMatchCount(0);
      setActiveIndex(-1);
    }
  }, [isOpen, focusTrigger, initialQuery, showReplaceInitially, clearHighlights]);

  // 查询词、匹配开关或正文内容变化时重新扫描
  useEffect(() => {
    if (!isOpen) return;
    scanAndHighlight(false);
  }, [isOpen, query, caseSensitive, useRegex, wholeWord, contentVersion]);

  // 组件卸载时清理高亮标记
  useEffect(() => {
    return () => clearHighlights();
  }, [clearHighlights]);

  const goToMatch = useCallback(
    (nextIdx: number) => {
      const ranges = matchesRef.current;
      if (ranges.length === 0) return;
      const wrapped = ((nextIdx % ranges.length) + ranges.length) % ranges.length;
      setActiveIndex(wrapped);
      applyHighlights(ranges, wrapped);
      scrollRangeIntoView(ranges[wrapped]);
    },
    [applyHighlights, scrollRangeIntoView]
  );

  const handleClose = useCallback(() => {
    clearHighlights();
    onClose();
    const activeReset = getEditorContainer();
    setTimeout(() => {
      activeReset?.focus({ preventScroll: true });
    }, 20);
  }, [clearHighlights, onClose, getEditorContainer]);

  // 查找栏打开时监听全局 F3 / Shift+F3 / Escape 快捷键
  useEffect(() => {
    if (!isOpen) return;
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      } else if (e.key === 'F3') {
        e.preventDefault();
        e.stopPropagation();
        goToMatch(e.shiftKey ? activeIndex - 1 : activeIndex + 1);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', onGlobalKeyDown, true);
  }, [isOpen, activeIndex, goToMatch, handleClose]);

  const handleReplaceCurrent = () => {
    if (!query || matchesRef.current.length === 0 || activeIndex < 0) return;
    const range = matchesRef.current[activeIndex];
    const activeReset = getEditorContainer();
    if (!range || !activeReset) return;

    try {
      const scrollTop = activeReset.scrollTop;
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
      const replaced = document.execCommand('insertText', false, replaceText);
      if (!replaced) {
        range.deleteContents();
        range.insertNode(document.createTextNode(replaceText));
        activeReset.dispatchEvent(new Event('input', { bubbles: true }));
      }
      activeReset.scrollTop = scrollTop;
      onSyncAfterReplace();

      setTimeout(() => {
        scanAndHighlight(false, activeIndex);
      }, 40);
    } catch (err) {
      console.warn('Replace failed:', err);
    }
  };

  const handleReplaceAllClick = () => {
    if (!query || regexError) return;
    const count = onReplaceAll(query, replaceText, caseSensitive, { useRegex, wholeWord });
    if (count > 0) {
      setTimeout(() => {
        scanAndHighlight(false, 0);
      }, 60);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="absolute top-[90px] right-6 z-40 flex items-start gap-1.5 p-2 rounded-xl bg-white/95 dark:bg-zinc-900/95 border border-[var(--border-strong)] shadow-2xl backdrop-blur-md text-xs animate-in fade-in slide-in-from-top-1 duration-150"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* 展开/收起替换抽屉按钮 */}
      <button
        type="button"
        onClick={() => setShowReplace(prev => !prev)}
        className="mt-1 p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        title={showReplace ? '收起替换栏' : '展开替换栏 (Ctrl+H)'}
      >
        <ChevronRight
          className={`w-3.5 h-3.5 transition-transform duration-150 ${showReplace ? 'rotate-90' : ''}`}
        />
      </button>

      <div className="flex flex-col gap-1.5">
        {/* 查找输入行 */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus-within:border-sky-500 transition-colors w-56">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              ref={findInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  goToMatch(e.shiftKey ? activeIndex - 1 : activeIndex + 1);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  handleClose();
                }
              }}
              placeholder="在当前文档中查找..."
              className="w-full bg-transparent outline-none text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
            />
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setCaseSensitive(prev => !prev)}
                className={`px-1 py-0.5 rounded text-[10px] font-mono font-bold transition-colors shrink-0 ${
                  caseSensitive
                    ? 'bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/40'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent'
                }`}
                title="区分大小写"
              >
                Aa
              </button>
              <button
                type="button"
                onClick={() => setWholeWord(prev => !prev)}
                className={`px-1 py-0.5 rounded text-[10px] font-mono font-bold transition-colors shrink-0 ${
                  wholeWord
                    ? 'bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/40'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent'
                }`}
                title="全字匹配 (\b)"
              >
                \b
              </button>
              <button
                type="button"
                onClick={() => setUseRegex(prev => !prev)}
                className={`px-1 py-0.5 rounded text-[10px] font-mono font-bold transition-colors shrink-0 ${
                  useRegex
                    ? 'bg-purple-500/20 text-purple-600 dark:text-purple-300 border border-purple-500/40'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent'
                }`}
                title="启用正则表达式 (.*)"
              >
                .*
              </button>
            </div>
          </div>

          {/* 匹配计数显示 */}
          <span
            className={`min-w-[54px] text-center font-mono text-[11px] tabular-nums ${
              regexError || (query && matchCount === 0) ? 'text-rose-500 font-semibold' : 'text-[var(--text-muted)]'
            }`}
            title={regexError || undefined}
          >
            {regexError ? '正则错误' : query ? (matchCount > 0 ? `${activeIndex + 1}/${matchCount}` : '无结果') : ''}
          </span>

          {/* 上下跳转与关闭按钮 */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => goToMatch(activeIndex - 1)}
              disabled={matchCount === 0}
              className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
              title="上一个匹配项 (Shift+Enter)"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => goToMatch(activeIndex + 1)}
              disabled={matchCount === 0}
              className="p-1 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
              title="下一个匹配项 (Enter)"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <CloseButton
              onClick={handleClose}
              title="关闭查找栏 (Esc)"
              size="sm"
              className="hover:bg-red-500/15 hover:text-red-500"
            />
          </div>
        </div>

        {/* 替换输入行 */}
        {showReplace && (
          <div className="flex items-center gap-1.5">
            <div className="flex items-center px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus-within:border-sky-500 transition-colors w-56">
              <input
                type="text"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleReplaceCurrent();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    handleClose();
                  }
                }}
                placeholder="替换为..."
                className="w-full bg-transparent outline-none text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
              />
            </div>

            <button
              type="button"
              onClick={handleReplaceCurrent}
              disabled={matchCount === 0}
              className="px-2 py-1 rounded-md bg-[var(--bg-hover)] hover:bg-sky-500/20 text-[var(--text-primary)] hover:text-sky-600 dark:hover:text-sky-400 disabled:opacity-35 disabled:pointer-events-none text-[11px] font-medium transition-colors"
              title="替换当前匹配项"
            >
              替换
            </button>
            <button
              type="button"
              onClick={handleReplaceAllClick}
              disabled={matchCount === 0}
              className="px-2 py-1 rounded-md bg-[var(--bg-hover)] hover:bg-sky-500/20 text-[var(--text-primary)] hover:text-sky-600 dark:hover:text-sky-400 disabled:opacity-35 disabled:pointer-events-none text-[11px] font-medium transition-colors"
              title="替换文档内全部匹配项"
            >
              全部
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
