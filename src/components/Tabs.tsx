/**
 * @file src/components/Tabs.tsx
 * @description 多文档顶部标签页切换栏，支持切换、拖拽排序、固定、右键菜单、未保存圆点提示、双击空白新建文档及中键/按钮关闭
 * @module 多标签页模块
 */
import React, { useState, useEffect, useRef } from 'react';
import {
  FileJson2,
  FileText,
  Plus,
  X,
  Pin,
  PinOff,
  Copy,
  FolderOpen,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { getDocumentBadgeLabel, isDocxFile, isJsonFile, isPlainTextFile } from '../utils/fileTypes';

export interface TabItem {
  id: string;
  name: string;
  path?: string;
  content: string;
  isDirty?: boolean;
  pinned?: boolean;
  scrollTop?: number;
  encoding?: 'utf-8' | 'gbk';
}

interface TabsProps {
  tabs: TabItem[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, e?: React.MouseEvent) => void;
  onNewTab: () => void;
  onOpenFile: () => void;
  onTogglePinTab?: (id: string) => void;
  onReorderTabs?: (fromId: string, toId: string) => void;
  onCloseOtherTabs?: (keepId: string) => void;
  onCloseTabsToRight?: (id: string) => void;
  onCloseSavedTabs?: () => void;
  onReopenClosedTab?: () => void;
  canReopenClosed?: boolean;
}

interface TabContextMenuState {
  tabId: string;
  x: number;
  y: number;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onOpenFile,
  onTogglePinTab,
  onReorderTabs,
  onCloseOtherTabs,
  onCloseTabsToRight,
  onCloseSavedTabs,
  onReopenClosedTab,
  canReopenClosed = false,
}) => {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<TabContextMenuState | null>(null);
  const ctxMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
        setCtxMenu(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [ctxMenu]);

  const ctxTab = ctxMenu ? tabs.find(t => t.id === ctxMenu.tabId) || null : null;
  const ctxIndex = ctxTab ? tabs.findIndex(t => t.id === ctxTab.id) : -1;
  const hasRightTabs = ctxIndex >= 0 && tabs.slice(ctxIndex + 1).some(t => !t.pinned);
  const hasOtherUnpinned = ctxTab ? tabs.some(t => t.id !== ctxTab.id && !t.pinned) : false;
  const hasSavedUnpinned = tabs.some(t => !t.isDirty && !t.pinned);

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // 忽略剪贴板权限异常
    }
    setCtxMenu(null);
  };

  return (
    <div
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) onNewTab();
      }}
      onWheel={(e) => {
        if (e.currentTarget) {
          e.currentTarget.scrollLeft += e.deltaY;
        }
      }}
      className="flex items-center bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] px-2 pt-1.5 overflow-x-auto select-none no-scrollbar"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        const targetName = tab.path || tab.name;
        const isJson = isJsonFile(targetName);
        const isTxt = isPlainTextFile(targetName);
        const isDocx = isDocxFile(targetName);
        const badge = getDocumentBadgeLabel(targetName);
        const isDropTarget = dropTargetId === tab.id && draggingId !== tab.id;

        return (
          <div
            key={tab.id}
            draggable={Boolean(onReorderTabs)}
            onDragStart={(e) => {
              if (!onReorderTabs) return;
              setDraggingId(tab.id);
              e.dataTransfer.effectAllowed = 'move';
              try {
                e.dataTransfer.setData('text/plain', tab.id);
              } catch {}
            }}
            onDragOver={(e) => {
              if (!draggingId || draggingId === tab.id) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (dropTargetId !== tab.id) setDropTargetId(tab.id);
            }}
            onDragLeave={() => {
              if (dropTargetId === tab.id) setDropTargetId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const fromId = draggingId || (() => {
                try { return e.dataTransfer.getData('text/plain'); } catch { return ''; }
              })();
              setDraggingId(null);
              setDropTargetId(null);
              if (fromId && fromId !== tab.id) {
                onReorderTabs?.(fromId, tab.id);
              }
            }}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTargetId(null);
            }}
            onClick={() => onSelectTab(tab.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setCtxMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
            }}
            onMouseDown={(e) => {
              // 鼠标中键点击关闭非固定标签页
              if (e.button === 1) {
                e.preventDefault();
                e.stopPropagation();
                if (!tab.pinned) {
                  onCloseTab(tab.id, e);
                }
              }
            }}
            className={`group relative flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-t-md cursor-pointer transition-colors duration-75 border-t border-x ${
              isActive
                ? 'mf-tab-active bg-[var(--bg-canvas)] text-[var(--text-heading)] font-medium border-[var(--border-subtle)] border-b-transparent shadow-sm'
                : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border-transparent'
            } ${draggingId === tab.id ? 'opacity-50' : ''} ${
              isDropTarget ? 'border-l-2 border-l-sky-500' : ''
            }`}
            style={{ maxWidth: tab.pinned ? '145px' : '200px' }}
            title={tab.pinned ? `[已固定] ${tab.path || tab.name}` : tab.path || tab.name}
          >
            {tab.pinned && (
              <Pin className="w-3 h-3 shrink-0 text-amber-500 dark:text-amber-400 rotate-45" />
            )}
            {isJson ? (
              <FileJson2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isActive ? 'text-cyan-600 dark:text-cyan-400' : 'text-cyan-500/70'
                }`}
              />
            ) : (
              <FileText
                className={`w-3.5 h-3.5 shrink-0 ${
                  isDocx
                    ? isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-blue-500/75'
                    : isTxt
                      ? isActive
                        ? 'text-amber-500 dark:text-amber-400'
                        : 'text-amber-500/70'
                      : isActive
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                }`}
              />
            )}
            <span className="truncate">{tab.name}</span>
            {badge && !tab.pinned && (
              <span
                className={`shrink-0 px-1 py-px rounded text-[9px] font-mono font-semibold leading-none border ${
                  isDocx
                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25'
                    : isJson
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/25'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/25'
                }`}
              >
                {badge}
              </span>
            )}

            {/* 未保存状态圆点与关闭按钮（固定标签页隐藏关闭按钮防误关） */}
            <div className="flex items-center ml-0.5">
              {tab.isDirty && (
                <span className={`w-2 h-2 rounded-full bg-[var(--accent)] ${tab.pinned ? '' : 'group-hover:hidden'}`} />
              )}
              {!tab.pinned && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id, e);
                  }}
                  className={`p-0.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors ${
                    tab.isDirty
                      ? 'hidden group-hover:block'
                      : isActive
                        ? 'opacity-70 hover:opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                  }`}
                  title="关闭标签 (Ctrl+W 或 鼠标中键)"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        );
      })}

      {/* 打开文件按钮 */}
      <button
        type="button"
        onClick={onOpenFile}
        className="p-1 ml-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] rounded transition-colors shrink-0"
        title="打开文件 (Ctrl+O)"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>

      {/* 标签页右键上下文菜单 */}
      {ctxMenu && ctxTab && (
        <div
          ref={ctxMenuRef}
          style={{
            top: `${Math.min(window.innerHeight - 280, Math.max(8, ctxMenu.y))}px`,
            left: `${Math.min(window.innerWidth - 210, Math.max(8, ctxMenu.x))}px`,
          }}
          className="fixed z-[9999] w-48 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-strong)] shadow-2xl p-1 text-xs text-[var(--text-primary)]"
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            onClick={() => {
              onTogglePinTab?.(ctxTab.id);
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left cursor-pointer"
          >
            {ctxTab.pinned ? (
              <PinOff className="w-3.5 h-3.5 text-amber-500" />
            ) : (
              <Pin className="w-3.5 h-3.5 text-amber-500" />
            )}
            <span>{ctxTab.pinned ? '取消固定标签页' : '固定标签页'}</span>
          </button>

          <div className="my-1 border-t border-[var(--border-subtle)]" />

          <button
            type="button"
            disabled={Boolean(ctxTab.pinned)}
            onClick={() => {
              onCloseTab(ctxTab.id);
              setCtxMenu(null);
            }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <X className="w-3.5 h-3.5 text-zinc-400" />
              <span>关闭当前标签</span>
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">Ctrl+W</span>
          </button>

          <button
            type="button"
            disabled={!hasOtherUnpinned}
            onClick={() => {
              onCloseOtherTabs?.(ctxTab.id);
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-zinc-400" />
            <span>关闭其他标签页</span>
          </button>

          <button
            type="button"
            disabled={!hasRightTabs}
            onClick={() => {
              onCloseTabsToRight?.(ctxTab.id);
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <X className="w-3.5 h-3.5 text-zinc-400" />
            <span>关闭右侧标签页</span>
          </button>

          <button
            type="button"
            disabled={!hasSavedUnpinned}
            onClick={() => {
              onCloseSavedTabs?.();
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-zinc-400" />
            <span>关闭已保存标签页</span>
          </button>

          <button
            type="button"
            disabled={!canReopenClosed}
            onClick={() => {
              onReopenClosedTab?.();
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-500" />
            <span>重新打开已关闭标签</span>
          </button>

          <div className="my-1 border-t border-[var(--border-subtle)]" />

          <button
            type="button"
            onClick={() => handleCopyText(ctxTab.name)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-zinc-400" />
            <span>复制文件名</span>
          </button>

          <button
            type="button"
            disabled={!ctxTab.path}
            onClick={() => ctxTab.path && handleCopyText(ctxTab.path)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-sky-500" />
            <span>复制完整路径</span>
          </button>

          <button
            type="button"
            disabled={!ctxTab.path}
            onClick={() => {
              if (ctxTab.path) window.electronAPI?.showItemInFolder(ctxTab.path);
              setCtxMenu(null);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none text-left cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-500" />
            <span>在资源管理器中显示</span>
          </button>
        </div>
      )}
    </div>
  );
};
