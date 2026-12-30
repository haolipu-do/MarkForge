/**
 * @file src/components/sidebar/SearchPanel.tsx
 * @description 侧边栏全文检索与替换面板，支持「当前文档 / 整个工作区」双模式、正则/全字/大小写、文件类型筛选、分组折叠与跨文件批量替换
 * @module 侧边栏导航模块
 */
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FileText,
  FolderSearch,
  FileSearch,
  ChevronDown,
  ChevronRight,
  Replace,
  ChevronsDownUp,
  ChevronsUpDown,
} from 'lucide-react';
import type { WorkspaceSearchMatch } from '../../types/electron';
import { buildSearchRegex, findRegexRanges } from '../../utils/searchRegex';

interface SearchPanelProps {
  markdownContent: string;
  folderPath?: string | null;
  isActive: boolean;
  focusTrigger?: number;
  getActiveEditorElement: () => HTMLElement | null;
  onOpenWorkspaceMatch?: (filePath: string, lineText: string, query: string) => Promise<void> | void;
  onAfterWorkspaceReplace?: (changedPaths: string[]) => void;
}

const MAX_RESULTS = 300;

function stripMarkdownForJump(s: string): string {
  return s
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s+/, '')
    .replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, '')
    .replace(/^\d+\.\s+/, '')
    .replace(/[*_`~]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase();
}

/**
 * 在编辑区 DOM 中定位检索命中文本，平滑滚动至视野居中并执行短暂背景高亮提示
 */
export function scrollAndHighlightInEditor(
  editorEl: HTMLElement | null,
  lineText: string,
  query: string
): boolean {
  if (!editorEl) return false;
  const cleanedLine = stripMarkdownForJump(lineText).slice(0, 32).trim();
  const queryLower = query.trim().toLowerCase();
  const needles = [cleanedLine, queryLower].filter(Boolean);
  if (needles.length === 0) return false;

  for (const needle of needles) {
    const walker = document.createTreeWalker(editorEl, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.toLowerCase().includes(needle)) {
        const parent = walker.currentNode.parentElement;
        if (parent) {
          const isFar = Math.abs(parent.getBoundingClientRect().top) > 1800;
          parent.scrollIntoView({ behavior: isFar ? 'auto' : 'smooth', block: 'center' });
          parent.style.transition = 'background-color 0.3s ease, border-radius 0.3s ease';
          parent.style.backgroundColor = 'rgba(56, 189, 248, 0.25)';
          parent.style.borderRadius = '4px';
          setTimeout(() => {
            parent.style.backgroundColor = 'transparent';
          }, 1400);
          return true;
        }
      }
    }
  }
  return false;
}

export const SearchPanel: React.FC<SearchPanelProps> = ({
  markdownContent,
  folderPath,
  isActive,
  focusTrigger,
  getActiveEditorElement,
  onOpenWorkspaceMatch,
  onAfterWorkspaceReplace,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [scope, setScope] = useState<'current' | 'workspace'>('current');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [extFilter, setExtFilter] = useState<'all' | 'md' | 'txt'>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [workspaceMatches, setWorkspaceMatches] = useState<WorkspaceSearchMatch[]>([]);
  const [workspaceTruncated, setWorkspaceTruncated] = useState(false);
  const [scannedFiles, setScannedFiles] = useState(0);
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!folderPath && scope === 'workspace') {
      setScope('current');
    }
  }, [folderPath, scope]);

  useEffect(() => {
    if (isActive) {
      setTimeout(() => {
        searchRef.current?.focus();
        searchRef.current?.select();
      }, 60);
    }
  }, [isActive, focusTrigger]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // 当前文档支持正则/全字/大小写扫描
  const { matches, truncated, currentError } = useMemo(() => {
    if (scope !== 'current') return { matches: [], truncated: false, currentError: null };
    const trimmed = debouncedQuery.trim();
    if (!trimmed || !markdownContent) return { matches: [], truncated: false, currentError: null };

    const { regex, error } = buildSearchRegex(trimmed, { caseSensitive, useRegex, wholeWord });
    if (error || !regex) return { matches: [], truncated: false, currentError: error || '正则错误' };

    const hits = findRegexRanges(markdownContent, regex, MAX_RESULTS + 1);
    const hasMore = hits.length > MAX_RESULTS;
    const limited = hasMore ? hits.slice(0, MAX_RESULTS) : hits;

    const results: { line: number; text: string }[] = [];
    let lineNum = 1;
    let lastPos = 0;

    for (const h of limited) {
      for (let k = lastPos; k < h.start; k++) {
        if (markdownContent.charCodeAt(k) === 10) lineNum++;
      }
      lastPos = h.start;
      const prevNl = markdownContent.lastIndexOf('\n', h.start);
      const lineStart = prevNl === -1 ? 0 : prevNl + 1;
      const nextNl = markdownContent.indexOf('\n', h.start);
      const lineEnd = nextNl === -1 ? markdownContent.length : nextNl;
      results.push({
        line: lineNum,
        text: markdownContent.slice(lineStart, Math.min(lineEnd, lineStart + 160)).trim(),
      });
    }

    return { matches: results, truncated: hasMore, currentError: null };
  }, [scope, debouncedQuery, markdownContent, caseSensitive, useRegex, wholeWord]);

  // 通过 Electron IPC 执行工作区跨文件检索
  useEffect(() => {
    if (scope !== 'workspace' || !folderPath || !debouncedQuery.trim()) {
      setWorkspaceMatches([]);
      setWorkspaceTruncated(false);
      setScannedFiles(0);
      setWorkspaceError(null);
      setWorkspaceLoading(false);
      return;
    }

    let cancelled = false;
    setWorkspaceLoading(true);
    setWorkspaceError(null);
    window.electronAPI
      ?.searchWorkspace?.(folderPath, debouncedQuery.trim(), {
        caseSensitive,
        useRegex,
        wholeWord,
        extFilter,
        maxResults: 400,
      })
      .then((res) => {
        if (cancelled || !res) return;
        setWorkspaceMatches(res.matches);
        setWorkspaceTruncated(res.truncated);
        setScannedFiles(res.scannedFiles);
        setWorkspaceError(res.error || null);
      })
      .finally(() => {
        if (!cancelled) setWorkspaceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scope, folderPath, debouncedQuery, caseSensitive, useRegex, wholeWord, extFilter, refreshTick]);

  const groupedWorkspaceMatches = useMemo(() => {
    const groups = new Map<string, { filePath: string; fileName: string; relPath: string; items: WorkspaceSearchMatch[] }>();
    for (const m of workspaceMatches) {
      let g = groups.get(m.filePath);
      if (!g) {
        g = { filePath: m.filePath, fileName: m.fileName, relPath: m.relPath, items: [] };
        groups.set(m.filePath, g);
      }
      g.items.push(m);
    }
    return Array.from(groups.values());
  }, [workspaceMatches]);

  const handleJumpToMatch = (text: string) => {
    try {
      scrollAndHighlightInEditor(getActiveEditorElement(), text, debouncedQuery);
    } catch (err) {
      console.warn('Failed to jump to search match:', err);
    }
  };

  const handleToggleAllGroups = () => {
    const anyExpanded = groupedWorkspaceMatches.some(g => !collapsedGroups[g.filePath]);
    if (anyExpanded) {
      const next: Record<string, boolean> = {};
      groupedWorkspaceMatches.forEach(g => { next[g.filePath] = true; });
      setCollapsedGroups(next);
    } else {
      setCollapsedGroups({});
    }
  };

  const handleWorkspaceReplaceAll = async () => {
    if (!folderPath || !debouncedQuery.trim() || !window.electronAPI?.replaceInWorkspace) return;
    if (workspaceMatches.length === 0) return;
    const confirmed = window.confirm(
      `确定要在当前筛选范围（${groupedWorkspaceMatches.length} 个文件）中，将「${debouncedQuery.trim()}」批量替换为「${replaceQuery}」吗？\n\n建议操作前已使用 Git 或备份重要文档。`
    );
    if (!confirmed) return;

    setReplaceNotice(null);
    const res = await window.electronAPI.replaceInWorkspace(folderPath, debouncedQuery.trim(), replaceQuery, {
      caseSensitive,
      useRegex,
      wholeWord,
      extFilter,
    });
    if (res.ok) {
      setReplaceNotice(`已替换 ${res.filesChanged} 个文件中的 ${res.totalReplaced} 处匹配`);
      if (res.changedPaths && res.changedPaths.length > 0) {
        onAfterWorkspaceReplace?.(res.changedPaths);
      }
      setRefreshTick(t => t + 1);
    } else {
      setReplaceNotice(res.error || '替换失败');
    }
  };

  return (
    <div className="space-y-2">
      {/* 检索范围切换器 */}
      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px]">
        <button
          type="button"
          onClick={() => setScope('current')}
          className={`flex items-center justify-center gap-1 py-1 rounded-md transition-colors cursor-pointer ${
            scope === 'current'
              ? 'bg-sky-500/15 text-sky-500 dark:text-sky-400 font-semibold'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FileSearch className="w-3 h-3" />
          <span>当前文档</span>
        </button>
        <button
          type="button"
          disabled={!folderPath}
          onClick={() => folderPath && setScope('workspace')}
          title={folderPath ? '搜索整个工作区文件夹' : '请先打开一个工作区文件夹'}
          className={`flex items-center justify-center gap-1 py-1 rounded-md transition-colors ${
            !folderPath
              ? 'opacity-40 cursor-not-allowed text-[var(--text-muted)]'
              : scope === 'workspace'
                ? 'bg-sky-500/15 text-sky-500 dark:text-sky-400 font-semibold cursor-pointer'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer'
          }`}
        >
          <FolderSearch className="w-3 h-3" />
          <span>整个工作区</span>
        </button>
      </div>

      {/* 搜索输入框与 Aa / \b / .* 开关 */}
      <div className="flex items-center gap-0.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus-within:border-sky-500 rounded px-1.5 py-1">
        <input
          ref={searchRef}
          type="text"
          placeholder={scope === 'workspace' ? '搜索工作区...' : '搜索当前文档...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none px-0.5"
        />
        <button
          type="button"
          onClick={() => setCaseSensitive(prev => !prev)}
          title="区分大小写"
          className={`px-1 py-0.5 rounded text-[9px] font-mono font-bold transition-colors shrink-0 cursor-pointer ${
            caseSensitive
              ? 'bg-sky-500/20 text-sky-500 dark:text-sky-400 border border-sky-500/40'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Aa
        </button>
        <button
          type="button"
          onClick={() => setWholeWord(prev => !prev)}
          title="全字匹配 (\b)"
          className={`px-1 py-0.5 rounded text-[9px] font-mono font-bold transition-colors shrink-0 cursor-pointer ${
            wholeWord
              ? 'bg-sky-500/20 text-sky-500 dark:text-sky-400 border border-sky-500/40'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          \b
        </button>
        <button
          type="button"
          onClick={() => setUseRegex(prev => !prev)}
          title="启用正则表达式 (.*)"
          className={`px-1 py-0.5 rounded text-[9px] font-mono font-bold transition-colors shrink-0 cursor-pointer ${
            useRegex
              ? 'bg-purple-500/20 text-purple-500 dark:text-purple-300 border border-purple-500/40'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          .*
        </button>
      </div>

      {/* 工作区文件类型过滤 & 替换展开按钮 */}
      {scope === 'workspace' && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1 text-[10px]">
            <div className="flex items-center gap-1">
              {([
                { id: 'all', label: '全部' },
                { id: 'md', label: '.md' },
                { id: 'txt', label: '.txt/.json' },
              ] as const).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExtFilter(opt.id)}
                  className={`px-1.5 py-0.5 rounded border transition-colors cursor-pointer ${
                    extFilter === opt.id
                      ? 'bg-sky-500/15 text-sky-500 dark:text-sky-400 border-sky-500/35 font-medium'
                      : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowReplace(prev => !prev)}
              className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                showReplace
                  ? 'bg-amber-500/15 text-amber-500 dark:text-amber-300'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
              }`}
              title="展开/收起跨文件批量替换"
            >
              <Replace className="w-3 h-3" />
              <span>替换</span>
            </button>
          </div>

          {showReplace && (
            <div className="flex items-center gap-1">
              <input
                type="text"
                placeholder="替换为..."
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                className="flex-1 min-w-0 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-amber-500 rounded px-2 py-1 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                disabled={workspaceMatches.length === 0 || Boolean(workspaceError)}
                onClick={() => void handleWorkspaceReplaceAll()}
                className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-600 dark:text-amber-300 disabled:opacity-40 disabled:pointer-events-none text-[11px] font-medium shrink-0 cursor-pointer"
              >
                全部替换
              </button>
            </div>
          )}

          {replaceNotice && (
            <div className="px-2 py-1 rounded bg-emerald-500/12 border border-emerald-500/30 text-[10px] text-emerald-600 dark:text-emerald-300">
              {replaceNotice}
            </div>
          )}
        </div>
      )}

      {scope === 'current' && debouncedQuery.trim() && (
        <div className="space-y-1">
          <div className={`text-[11px] px-1 ${currentError ? 'text-rose-500' : 'text-[var(--text-muted)]'}`}>
            {currentError
              ? `正则错误：${currentError}`
              : truncated
                ? `已展示前 ${MAX_RESULTS} 条匹配（请补充更精确关键词）`
                : `共找到 ${matches.length} 条匹配`}
          </div>
          {matches.map((res, i) => (
            <div
              key={`${res.line}-${i}`}
              onClick={() => handleJumpToMatch(res.text)}
              className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-xs cursor-pointer border border-transparent hover:border-[var(--border-subtle)] flex items-center justify-between"
              title="点击定位到该处内容"
            >
              <div className="flex items-center gap-1.5 overflow-hidden">
                <span className="text-sky-400 font-mono text-[10px] shrink-0 font-semibold">L{res.line}</span>
                <span className="text-[var(--text-primary)] truncate">{res.text}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {scope === 'workspace' && debouncedQuery.trim() && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] px-1">
            <span className={workspaceError ? 'text-rose-500' : 'text-[var(--text-muted)]'}>
              {workspaceError
                ? `正则错误：${workspaceError}`
                : workspaceLoading
                  ? '正在扫描工作区文档...'
                  : workspaceTruncated
                    ? `已扫描 ${scannedFiles} 文件，展示前 ${workspaceMatches.length} 条`
                    : `${groupedWorkspaceMatches.length} 文件 · ${workspaceMatches.length} 处匹配`}
            </span>
            {groupedWorkspaceMatches.length > 1 && (
              <button
                type="button"
                onClick={handleToggleAllGroups}
                className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="折叠/展开全部文件分组"
              >
                {groupedWorkspaceMatches.some(g => !collapsedGroups[g.filePath]) ? (
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {!workspaceLoading &&
            !workspaceError &&
            groupedWorkspaceMatches.map((group) => {
              const isCollapsed = Boolean(collapsedGroups[group.filePath]);
              return (
                <div key={group.filePath} className="space-y-0.5">
                  <div
                    onClick={() =>
                      setCollapsedGroups(prev => ({ ...prev, [group.filePath]: !prev[group.filePath] }))
                    }
                    className="flex items-center justify-between px-1.5 py-1 rounded bg-[var(--bg-hover)]/60 hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-heading)] cursor-pointer"
                    title={group.relPath}
                  >
                    <div className="flex items-center gap-1 truncate min-w-0">
                      {isCollapsed ? (
                        <ChevronRight className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronDown className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <FileText className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="truncate">{group.relPath}</span>
                    </div>
                    <span className="text-[10px] font-mono text-sky-400 shrink-0 ml-1">{group.items.length}</span>
                  </div>

                  {!isCollapsed &&
                    group.items.map((item, idx) => (
                      <div
                        key={`${item.filePath}-${item.line}-${idx}`}
                        onClick={() => onOpenWorkspaceMatch?.(item.filePath, item.text, debouncedQuery)}
                        className="pl-4 pr-1.5 py-1 rounded hover:bg-[var(--bg-hover)] text-xs cursor-pointer flex items-center gap-1.5"
                        title="点击打开文档并定位"
                      >
                        <span className="text-sky-400 font-mono text-[10px] shrink-0 font-semibold">L{item.line}</span>
                        <span className="text-[var(--text-primary)] truncate">{item.text}</span>
                      </div>
                    ))}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
