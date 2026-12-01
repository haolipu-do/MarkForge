/**
 * @file src/components/sidebar/SearchPanel.tsx
 * @description 侧边栏全文检索面板，支持「当前文档 / 整个工作区」双模式检索、大小写敏感切换与精准跳转定位
 * @module 侧边栏导航模块
 */
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { FileText, FolderSearch, FileSearch } from 'lucide-react';
import type { WorkspaceSearchMatch } from '../../types/electron';

interface SearchPanelProps {
  markdownContent: string;
  folderPath?: string | null;
  isActive: boolean;
  focusTrigger?: number;
  getActiveEditorElement: () => HTMLElement | null;
  onOpenWorkspaceMatch?: (filePath: string, lineText: string, query: string) => Promise<void> | void;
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
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [scope, setScope] = useState<'current' | 'workspace'>('current');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceMatches, setWorkspaceMatches] = useState<WorkspaceSearchMatch[]>([]);
  const [workspaceTruncated, setWorkspaceTruncated] = useState(false);
  const [scannedFiles, setScannedFiles] = useState(0);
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

  // Zero-split single-pass scan for current document
  const { matches, truncated } = useMemo(() => {
    if (scope !== 'current') return { matches: [], truncated: false };
    const trimmed = debouncedQuery.trim();
    if (!trimmed || !markdownContent) return { matches: [], truncated: false };

    const q = caseSensitive ? trimmed : trimmed.toLowerCase();
    const hayDoc = caseSensitive ? markdownContent : markdownContent.toLowerCase();
    const results: { line: number; text: string }[] = [];
    let idx = 0;
    let lineNum = 1;
    let lastPos = 0;
    let hasMore = false;

    while ((idx = hayDoc.indexOf(q, idx)) !== -1) {
      for (let k = lastPos; k < idx; k++) {
        if (markdownContent.charCodeAt(k) === 10) lineNum++;
      }
      lastPos = idx;

      const prevNewline = markdownContent.lastIndexOf('\n', idx);
      const lineStart = prevNewline === -1 ? 0 : prevNewline + 1;
      const nextNewline = markdownContent.indexOf('\n', idx);
      const lineEnd = nextNewline === -1 ? markdownContent.length : nextNewline;

      results.push({
        line: lineNum,
        text: markdownContent.slice(lineStart, Math.min(lineEnd, lineStart + 160)).trim(),
      });

      if (results.length >= MAX_RESULTS) {
        hasMore = hayDoc.indexOf(q, lineEnd + 1) !== -1;
        break;
      }
      idx = lineEnd + 1;
    }

    return { matches: results, truncated: hasMore };
  }, [scope, debouncedQuery, markdownContent, caseSensitive]);

  // Cross-file workspace search via Electron IPC
  useEffect(() => {
    if (scope !== 'workspace' || !folderPath || !debouncedQuery.trim()) {
      setWorkspaceMatches([]);
      setWorkspaceTruncated(false);
      setScannedFiles(0);
      setWorkspaceLoading(false);
      return;
    }

    let cancelled = false;
    setWorkspaceLoading(true);
    window.electronAPI
      ?.searchWorkspace?.(folderPath, debouncedQuery.trim(), { caseSensitive, maxResults: 400 })
      .then((res) => {
        if (cancelled || !res) return;
        setWorkspaceMatches(res.matches);
        setWorkspaceTruncated(res.truncated);
        setScannedFiles(res.scannedFiles);
      })
      .finally(() => {
        if (!cancelled) setWorkspaceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scope, folderPath, debouncedQuery, caseSensitive]);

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

  return (
    <div className="space-y-2.5">
      {/* Scope Switcher */}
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

      {/* Search Input + Case Toggle */}
      <div className="flex items-center gap-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus-within:border-sky-500 rounded px-2 py-1">
        <input
          ref={searchRef}
          type="text"
          placeholder={scope === 'workspace' ? '跨文件搜索工作区内容...' : '搜索当前文档内容...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setCaseSensitive(prev => !prev)}
          title="区分大小写"
          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors shrink-0 cursor-pointer ${
            caseSensitive
              ? 'bg-sky-500/20 text-sky-500 dark:text-sky-400 border border-sky-500/40'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Aa
        </button>
      </div>

      {scope === 'current' && debouncedQuery.trim() && (
        <div className="space-y-1">
          <div className="text-[11px] text-[var(--text-muted)] px-1">
            {truncated ? `已展示前 ${MAX_RESULTS} 条匹配（请补充更精确关键词）` : `共找到 ${matches.length} 条匹配`}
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
        <div className="space-y-2">
          <div className="text-[11px] text-[var(--text-muted)] px-1">
            {workspaceLoading
              ? '正在扫描工作区文档...'
              : workspaceTruncated
                ? `已扫描 ${scannedFiles} 个文件，展示前 ${workspaceMatches.length} 条匹配`
                : `已扫描 ${scannedFiles} 个文件，在 ${groupedWorkspaceMatches.length} 个文档中找到 ${workspaceMatches.length} 条匹配`}
          </div>

          {!workspaceLoading &&
            groupedWorkspaceMatches.map((group) => (
              <div key={group.filePath} className="space-y-0.5">
                <div
                  className="flex items-center justify-between px-1.5 py-1 rounded bg-[var(--bg-hover)]/60 text-[11px] font-medium text-[var(--text-heading)]"
                  title={group.relPath}
                >
                  <div className="flex items-center gap-1.5 truncate min-w-0">
                    <FileText className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="truncate">{group.relPath}</span>
                  </div>
                  <span className="text-[10px] font-mono text-sky-400 shrink-0 ml-1">{group.items.length}</span>
                </div>

                {group.items.map((item, idx) => (
                  <div
                    key={`${item.filePath}-${item.line}-${idx}`}
                    onClick={() => onOpenWorkspaceMatch?.(item.filePath, item.text, debouncedQuery)}
                    className="pl-3 pr-1.5 py-1 rounded hover:bg-[var(--bg-hover)] text-xs cursor-pointer flex items-center gap-1.5"
                    title="点击打开文档并定位"
                  >
                    <span className="text-sky-400 font-mono text-[10px] shrink-0 font-semibold">L{item.line}</span>
                    <span className="text-[var(--text-primary)] truncate">{item.text}</span>
                  </div>
                ))}
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
