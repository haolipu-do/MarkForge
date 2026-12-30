/**
 * @file src/components/sidebar/FileTreePanel.tsx
 * @description 工作区递归文件目录树面板，提供文件夹打开、快速筛选、排序、一键折叠、刷新及新建/重命名/删除交互
 * @module 侧边栏导航模块
 */
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ChevronRight,
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  Plus,
  FolderPlus,
  RefreshCw,
  Trash2,
  Edit2,
  Image as ImageIcon,
  FileJson2,
  Search,
  X,
  ArrowUpDown,
  ChevronsDownUp,
  History,
} from 'lucide-react';
import { FileItem } from '../../types/electron';
import { getDocumentBadgeLabel, isDocxFile, isJsonFile, isPlainTextFile } from '../../utils/fileTypes';

const IMAGE_FILE_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico)$/i;
const SORT_STORAGE_KEY = 'markforge-tree-sort-v1';

export type TreeSortMode = 'name-asc' | 'name-desc' | 'mtime-desc';

const SORT_CYCLE: TreeSortMode[] = ['name-asc', 'name-desc', 'mtime-desc'];
const SORT_LABELS: Record<TreeSortMode, string> = {
  'name-asc': '名称 A→Z',
  'name-desc': '名称 Z→A',
  'mtime-desc': '最近修改',
};

function sortTree(items: FileItem[], mode: TreeSortMode): FileItem[] {
  const sorted = [...items].sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;
    if (a.isDirectory && b.isDirectory) {
      return mode === 'name-desc'
        ? b.name.localeCompare(a.name, 'zh-CN')
        : a.name.localeCompare(b.name, 'zh-CN');
    }
    if (mode === 'mtime-desc') {
      const diff = (b.mtimeMs || 0) - (a.mtimeMs || 0);
      if (diff !== 0) return diff;
    }
    return mode === 'name-desc'
      ? b.name.localeCompare(a.name, 'zh-CN')
      : a.name.localeCompare(b.name, 'zh-CN');
  });

  return sorted.map(item =>
    item.isDirectory && item.children ? { ...item, children: sortTree(item.children, mode) } : item
  );
}

function filterTree(items: FileItem[], queryLower: string, showTxtFiles: boolean): FileItem[] {
  const out: FileItem[] = [];
  for (const item of items) {
    if (item.isDirectory) {
      const filteredChildren = item.children ? filterTree(item.children, queryLower, showTxtFiles) : [];
      const selfMatches = !queryLower || item.name.toLowerCase().includes(queryLower);
      if (!queryLower || filteredChildren.length > 0 || selfMatches) {
        out.push({ ...item, children: filteredChildren });
      }
    } else {
      const isTxtOrJson = isPlainTextFile(item.name) || isJsonFile(item.name);
      if (isTxtOrJson && !showTxtFiles) continue;
      if (!queryLower || item.name.toLowerCase().includes(queryLower)) {
        out.push(item);
      }
    }
  }
  return out;
}

interface FileTreePanelProps {
  folderPath: string | null;
  fileTree: FileItem[];
  onOpenFile: (path: string, name: string) => void;
  onOpenFolder: () => void;
  onCreateFile: (dirPath: string) => void;
  onCreateFolder: (dirPath: string) => void;
  onDeleteItem: (path: string) => void;
  onRenameItem: (path: string, oldName: string) => void;
  onRefreshFolder: () => void;
  onLoadFolderChildren?: (dirPath: string) => Promise<void> | void;
  onMoveItem?: (srcPath: string, destDir: string) => Promise<void> | void;
  recentFolders?: string[];
  onSwitchFolder?: (dirPath: string) => Promise<void> | void;
}

export const FileTreePanel: React.FC<FileTreePanelProps> = ({
  folderPath,
  fileTree,
  onOpenFile,
  onOpenFolder,
  onCreateFile,
  onCreateFolder,
  onDeleteItem,
  onRenameItem,
  onRefreshFolder,
  onLoadFolderChildren,
  onMoveItem,
  recentFolders = [],
  onSwitchFolder,
}) => {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dropDirPath, setDropDirPath] = useState<string | null>(null);
  const [showRecentMenu, setShowRecentMenu] = useState(false);
  const recentMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showRecentMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (recentMenuRef.current && !recentMenuRef.current.contains(e.target as Node)) {
        setShowRecentMenu(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowRecentMenu(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showRecentMenu]);
  const [showTxtFiles, setShowTxtFiles] = useState<boolean>(() => {
    return localStorage.getItem('markforge-show-txt-files') !== '0';
  });
  const [sortMode, setSortMode] = useState<TreeSortMode>(() => {
    const saved = localStorage.getItem(SORT_STORAGE_KEY);
    return saved === 'name-desc' || saved === 'mtime-desc' ? saved : 'name-asc';
  });

  const handleToggleShowTxt = () => {
    setShowTxtFiles(prev => {
      const next = !prev;
      localStorage.setItem('markforge-show-txt-files', next ? '1' : '0');
      return next;
    });
  };

  const handleCycleSort = () => {
    setSortMode(prev => {
      const idx = SORT_CYCLE.indexOf(prev);
      const next = SORT_CYCLE[(idx + 1) % SORT_CYCLE.length];
      localStorage.setItem(SORT_STORAGE_KEY, next);
      return next;
    });
  };

  const hasExpandedFolder = useMemo(
    () => Object.values(expandedFolders).some(Boolean),
    [expandedFolders]
  );

  const handleCollapseAll = () => {
    setExpandedFolders({});
  };

  const toggleFolder = (item: FileItem) => {
    const nextExpanded = !expandedFolders[item.path];
    setExpandedFolders(prev => ({ ...prev, [item.path]: nextExpanded }));
    if (nextExpanded && item.children === undefined) {
      onLoadFolderChildren?.(item.path);
    }
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshFolder();
    } finally {
      setTimeout(() => setIsRefreshing(false), 600);
    }
  };

  const queryLower = filterText.trim().toLowerCase();
  const visibleTree = useMemo(() => {
    const filtered = filterTree(fileTree, queryLower, showTxtFiles);
    return sortTree(filtered, sortMode);
  }, [fileTree, queryLower, showTxtFiles, sortMode]);

  const renderItem = (item: FileItem, depth = 0) => {
    const isExpanded = Boolean(queryLower) || Boolean(expandedFolders[item.path]);
    const isMd = /\.(md|markdown)$/i.test(item.name);
    const isTxt = isPlainTextFile(item.name);
    const isJson = isJsonFile(item.name);
    const isDocx = isDocxFile(item.name);
    const isImg = IMAGE_FILE_RE.test(item.name);
    const badgeLabel = getDocumentBadgeLabel(item.name);

    if (item.isDirectory) {
      const isDropHere = dropDirPath === item.path;
      return (
        <div key={item.path} className="select-none">
          <div
            draggable={Boolean(onMoveItem)}
            onDragStart={(e) => {
              e.stopPropagation();
              setDraggedPath(item.path);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (!draggedPath || draggedPath === item.path) return;
              const srcLower = draggedPath.toLowerCase();
              const destLower = item.path.toLowerCase();
              if (destLower.startsWith(srcLower + '\\') || destLower.startsWith(srcLower + '/')) return;
              e.preventDefault();
              e.stopPropagation();
              if (dropDirPath !== item.path) setDropDirPath(item.path);
            }}
            onDragLeave={() => {
              if (dropDirPath === item.path) setDropDirPath(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const src = draggedPath;
              setDraggedPath(null);
              setDropDirPath(null);
              if (src && src !== item.path) {
                void onMoveItem?.(src, item.path);
              }
            }}
            onDragEnd={() => {
              setDraggedPath(null);
              setDropDirPath(null);
            }}
            onClick={() => toggleFolder(item)}
            className={`group flex items-center justify-between py-1 px-2 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-xs transition-colors ${
              isDropHere ? 'bg-sky-500/15 ring-1 ring-sky-500/60' : ''
            }`}
            style={{ paddingLeft: `${depth * 12 + 8}px` }}
          >
            <div className="flex items-center gap-1.5 truncate text-[var(--text-muted)] group-hover:text-[var(--text-primary)]">
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              )}
              {isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate font-medium">{item.name}</span>
            </div>

            <div className="hidden group-hover:flex items-center gap-1">
              <button
                onClick={(e) => { e.stopPropagation(); onCreateFile(item.path); }}
                className="p-0.5 hover:text-sky-400 text-zinc-400 cursor-pointer"
                title="在此文件夹新建文档"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onCreateFolder(item.path); }}
                className="p-0.5 hover:text-amber-400 text-zinc-400 cursor-pointer"
                title="在此新建子文件夹"
              >
                <FolderPlus className="w-3 h-3" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onRenameItem(item.path, item.name); }}
                className="p-0.5 hover:text-indigo-400 text-zinc-400 cursor-pointer"
                title="重命名文件夹"
              >
                <Edit2 className="w-3 h-3" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onDeleteItem(item.path); }}
                className="p-0.5 hover:text-rose-400 text-zinc-400 cursor-pointer"
                title="删除文件夹"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          {isExpanded && item.children && (
            <div>{item.children.map(child => renderItem(child, depth + 1))}</div>
          )}
        </div>
      );
    }

    return (
      <div
        key={item.path}
        draggable={Boolean(onMoveItem)}
        onDragStart={(e) => {
          e.stopPropagation();
          setDraggedPath(item.path);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDraggedPath(null);
          setDropDirPath(null);
        }}
        onClick={() => onOpenFile(item.path, item.name)}
        className={`group flex items-center justify-between py-1 px-2 rounded hover:bg-[var(--bg-hover)] cursor-pointer text-xs transition-colors ${
          draggedPath === item.path ? 'opacity-50' : ''
        }`}
        style={{ paddingLeft: `${depth * 12 + 20}px` }}
      >
        <div className="flex items-center gap-1.5 truncate text-[var(--text-muted)] group-hover:text-[var(--text-primary)]">
          {isImg ? (
            <ImageIcon className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
          ) : isJson ? (
            <FileJson2 className="w-3.5 h-3.5 shrink-0 text-cyan-500 dark:text-cyan-400" />
          ) : (
            <FileText
              className={`w-3.5 h-3.5 shrink-0 ${
                isDocx
                  ? 'text-blue-500 dark:text-blue-400'
                  : isMd
                    ? 'text-sky-400'
                    : isTxt
                      ? 'text-amber-400'
                      : 'text-zinc-500'
              }`}
            />
          )}
          <span className="truncate">{item.name}</span>
          {badgeLabel && (
            <span
              className={`shrink-0 px-1 py-px rounded text-[9px] font-mono leading-none border ${
                isDocx
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/25'
                  : isJson
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/25'
                    : 'bg-amber-500/15 text-amber-500 dark:text-amber-300 border-amber-500/25'
              }`}
            >
              {badgeLabel}
            </span>
          )}
        </div>

        <div className="hidden group-hover:flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); onRenameItem(item.path, item.name); }}
            className="p-0.5 hover:text-amber-400 text-zinc-400"
            title="重命名"
          >
            <Edit2 className="w-3 h-3" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDeleteItem(item.path); }}
            className="p-0.5 hover:text-rose-400 text-zinc-400"
            title="删除文件"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div
        ref={recentMenuRef}
        onDragOver={(e) => {
          if (!folderPath || !draggedPath) return;
          e.preventDefault();
          if (dropDirPath !== folderPath) setDropDirPath(folderPath);
        }}
        onDragLeave={() => {
          if (folderPath && dropDirPath === folderPath) setDropDirPath(null);
        }}
        onDrop={(e) => {
          if (!folderPath || !draggedPath) return;
          e.preventDefault();
          const src = draggedPath;
          setDraggedPath(null);
          setDropDirPath(null);
          void onMoveItem?.(src, folderPath);
        }}
        className={`relative flex items-center justify-between mb-1.5 px-1 gap-1 rounded ${
          folderPath && dropDirPath === folderPath ? 'bg-sky-500/15 ring-1 ring-sky-500/60' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => recentFolders.length > 0 && setShowRecentMenu(prev => !prev)}
          className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider truncate min-w-0 flex-1 text-left flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
          title={folderPath ? `${folderPath}（点击切换最近工作区）` : '未打开文件夹'}
        >
          <span className="truncate">{folderPath ? folderPath.split(/[\\/]/).pop() : '未打开文件夹'}</span>
          {recentFolders.length > 1 && <History className="w-3 h-3 shrink-0 opacity-60" />}
        </button>

        {showRecentMenu && recentFolders.length > 0 && (
          <div className="absolute left-0 top-full mt-1 w-56 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] shadow-2xl p-1 z-50 text-xs">
            <div className="px-2 py-1 text-[10px] font-semibold text-[var(--text-muted)]">最近打开的工作区</div>
            {recentFolders.map((fp) => {
              const name = fp.split(/[\\/]/).pop() || fp;
              const isCur = folderPath && fp.toLowerCase() === folderPath.toLowerCase();
              return (
                <button
                  key={fp}
                  type="button"
                  onClick={() => {
                    setShowRecentMenu(false);
                    if (!isCur) void onSwitchFolder?.(fp);
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded-md hover:bg-[var(--bg-hover)] truncate cursor-pointer ${
                    isCur ? 'text-sky-500 font-semibold' : 'text-[var(--text-primary)]'
                  }`}
                  title={fp}
                >
                  <div className="truncate">{name}</div>
                  <div className="text-[9px] text-[var(--text-muted)] truncate">{fp}</div>
                </button>
              );
            })}
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => {
                setShowRecentMenu(false);
                onOpenFolder();
              }}
              className="w-full text-left px-2 py-1 rounded-md hover:bg-[var(--bg-hover)] text-sky-500 text-[11px] cursor-pointer"
            >
              浏览其他文件夹...
            </button>
          </div>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
          {folderPath && (
            <>
              <button
                type="button"
                onClick={handleToggleShowTxt}
                className={`px-1 py-0.5 rounded text-[9px] font-mono font-semibold border transition-colors cursor-pointer ${
                  showTxtFiles
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-600 dark:text-amber-300'
                    : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] opacity-60'
                }`}
                title={showTxtFiles ? '已显示 TXT/LOG/JSON 文件（点击隐藏）' : '已隐藏 TXT/LOG/JSON 文件（点击显示）'}
              >
                TXT
              </button>
              <button
                type="button"
                onClick={handleCycleSort}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-sky-400 transition-colors cursor-pointer"
                title={`切换排序（当前：${SORT_LABELS[sortMode]}）`}
              >
                <ArrowUpDown className="w-3 h-3" />
              </button>
              {hasExpandedFolder && (
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  title="全部折叠"
                >
                  <ChevronsDownUp className="w-3 h-3" />
                </button>
              )}
              <button
                onClick={() => onCreateFile(folderPath)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-sky-400 transition-colors cursor-pointer"
                title="新建文件 (.md / .txt / .json)"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onCreateFolder(folderPath)}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-amber-400 transition-colors cursor-pointer"
                title="新建子文件夹"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleRefresh}
                className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="刷新目录 (Ctrl+R)"
              >
                <RefreshCw className={`w-3.5 h-3.5 transition-transform ${isRefreshing ? 'animate-spin text-sky-400' : ''}`} />
              </button>
            </>
          )}
        </div>
      </div>

      {folderPath ? (
        <div className="space-y-1.5">
          {/* 文件名快速筛选输入框 */}
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus-within:border-sky-500 transition-colors">
            <Search className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`筛选文件（${SORT_LABELS[sortMode]}）...`}
              className="flex-1 min-w-0 bg-transparent text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="清空筛选"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="space-y-0.5">
            {visibleTree.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-[var(--text-muted)]">
                {queryLower ? '未匹配到符合条件的文件' : '当前目录暂无支持的文档'}
              </div>
            ) : (
              visibleTree.map(item => renderItem(item, 0))
            )}
          </div>
        </div>
      ) : (
        <div className="py-8 px-4 text-center">
          <FolderOpen className="w-10 h-10 mx-auto text-zinc-500 mb-2 opacity-60" />
          <p className="text-xs text-[var(--text-muted)] mb-3">暂未打开工作区文件夹</p>
          <button
            onClick={onOpenFolder}
            className="px-3 py-1.5 bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white rounded text-xs font-medium transition-colors shadow-sm w-full"
          >
            打开文件夹
          </button>
        </div>
      )}
    </div>
  );
};
