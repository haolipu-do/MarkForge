/**
 * @file src/components/Sidebar.tsx
 * @description 左侧导航停靠栏容器，支持折叠切换与文件树、大纲视图、文档检索及双链关系四大面板切换
 * @module 侧边栏导航模块
 */
import React, { useState, useCallback, Suspense } from 'react';
import { FolderTree, Search, ListTree, PanelLeftClose, PanelLeft, Link2, Tag } from 'lucide-react';
import { FileItem } from '../types/electron';
import { FileTreePanel } from './sidebar/FileTreePanel';
import type { MarkdownHeading } from '../utils/markdownStats';

const OutlinePanel = React.lazy(() =>
  import('./sidebar/OutlinePanel').then(m => ({ default: m.OutlinePanel }))
);
const SearchPanel = React.lazy(() =>
  import('./sidebar/SearchPanel').then(m => ({ default: m.SearchPanel }))
);
const BacklinksPanel = React.lazy(() =>
  import('./sidebar/BacklinksPanel').then(m => ({ default: m.BacklinksPanel }))
);
const TagsPanel = React.lazy(() =>
  import('./sidebar/TagsPanel').then(m => ({ default: m.TagsPanel }))
);

export type SidebarTabType = 'files' | 'outline' | 'search' | 'links' | 'tags';

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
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
  onOpenWorkspaceMatch?: (filePath: string, lineText: string, query: string) => Promise<void> | void;
  onAfterWorkspaceReplace?: (changedPaths: string[]) => void;
  markdownContent: string;
  parsedHeadings?: MarkdownHeading[];
  activeFilePath?: string;
  onOpenWikiNote?: (filePath: string) => void;
  onCreateWikiNote?: (targetName: string) => Promise<void> | void;
  onOpenGraph?: () => void;
  activeTab?: SidebarTabType;
  onTabChange?: (tab: SidebarTabType) => void;
  searchFocusTrigger?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onToggle,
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
  recentFolders,
  onSwitchFolder,
  onOpenWorkspaceMatch,
  onAfterWorkspaceReplace,
  markdownContent,
  parsedHeadings,
  activeFilePath,
  onOpenWikiNote,
  onCreateWikiNote,
  onOpenGraph,
  activeTab: externalTab,
  onTabChange,
  searchFocusTrigger,
}) => {
  const [internalTab, setInternalTab] = useState<SidebarTabType>('files');
  const currentTab = externalTab !== undefined ? externalTab : internalTab;

  const handleTabClick = (tab: SidebarTabType) => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  const getActiveEditorElement = useCallback((): HTMLElement | null => {
    const scope = document.querySelector<HTMLElement>('[data-mf-active-editor="true"]') || document;
    const visibleIr = Array.from(scope.querySelectorAll<HTMLElement>('.vditor-ir .vditor-reset')).find(
      el => el.clientHeight > 0
    );
    if (visibleIr) return visibleIr;
    const visible = Array.from(scope.querySelectorAll<HTMLElement>('.vditor-reset')).find(
      el => el.clientHeight > 0
    );
    return visible || scope.querySelector<HTMLElement>('.vditor-reset');
  }, []);

  if (!isOpen) {
    return (
      <div className="w-[38px] bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col items-center py-2 gap-3 shrink-0">
        <button
          onClick={onToggle}
          className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          title="展开侧边栏 (Ctrl+\)"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <aside className="w-64 bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col h-full shrink-0 select-none">
      {/* 顶部功能标签栏 */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-2 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={() => handleTabClick('files')}
            className={`p-1.5 rounded transition-colors ${
              currentTab === 'files' ? 'bg-[var(--bg-hover)] text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="资源管理器"
          >
            <FolderTree className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleTabClick('outline')}
            className={`p-1.5 rounded transition-colors ${
              currentTab === 'outline' ? 'bg-[var(--bg-hover)] text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="文档大纲视图 (Ctrl+Alt+O)"
          >
            <ListTree className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleTabClick('search')}
            className={`p-1.5 rounded transition-colors ${
              currentTab === 'search' ? 'bg-[var(--bg-hover)] text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="文档内容搜索 (Ctrl+F)"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleTabClick('links')}
            className={`p-1.5 rounded transition-colors ${
              currentTab === 'links' ? 'bg-[var(--bg-hover)] text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="双链关系与知识图谱"
          >
            <Link2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleTabClick('tags')}
            className={`p-1.5 rounded transition-colors ${
              currentTab === 'tags' ? 'bg-[var(--bg-hover)] text-[var(--accent)] font-semibold' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="标签与文档属性"
          >
            <Tag className="w-4 h-4" />
          </button>
        </div>

        <button
          onClick={onToggle}
          className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          title="折叠侧栏 (Ctrl+\)"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      {/* 侧栏面板内容区 */}
      <div className="flex-1 overflow-y-auto p-2">
        {currentTab === 'files' && (
          <FileTreePanel
            folderPath={folderPath}
            fileTree={fileTree}
            onOpenFile={onOpenFile}
            onOpenFolder={onOpenFolder}
            onCreateFile={onCreateFile}
            onCreateFolder={onCreateFolder}
            onDeleteItem={onDeleteItem}
            onRenameItem={onRenameItem}
            onRefreshFolder={onRefreshFolder}
            onLoadFolderChildren={onLoadFolderChildren}
            onMoveItem={onMoveItem}
            recentFolders={recentFolders}
            onSwitchFolder={onSwitchFolder}
          />
        )}

        {currentTab === 'search' && (
          <Suspense fallback={null}>
            <SearchPanel
              markdownContent={markdownContent}
              folderPath={folderPath}
              isActive={currentTab === 'search' && isOpen}
              focusTrigger={searchFocusTrigger}
              getActiveEditorElement={getActiveEditorElement}
              onOpenWorkspaceMatch={onOpenWorkspaceMatch}
              onAfterWorkspaceReplace={onAfterWorkspaceReplace}
            />
          </Suspense>
        )}

        {currentTab === 'outline' && (
          <Suspense fallback={null}>
            <OutlinePanel
              markdownContent={markdownContent}
              parsedHeadings={parsedHeadings}
              isActive={currentTab === 'outline' && isOpen}
              getActiveEditorElement={getActiveEditorElement}
            />
          </Suspense>
        )}

        {currentTab === 'links' && (
          <Suspense fallback={null}>
            <BacklinksPanel
              folderPath={folderPath}
              activeFilePath={activeFilePath}
              markdownContent={markdownContent}
              isActive={currentTab === 'links' && isOpen}
              onOpenNote={(p) => onOpenWikiNote?.(p)}
              onCreateWikiNote={async (targetName) => { await onCreateWikiNote?.(targetName); }}
              onOpenGraph={() => onOpenGraph?.()}
            />
          </Suspense>
        )}

        {currentTab === 'tags' && (
          <Suspense fallback={null}>
            <TagsPanel
              folderPath={folderPath}
              markdownContent={markdownContent}
              isActive={currentTab === 'tags' && isOpen}
              onOpenNote={(p) => onOpenWikiNote?.(p)}
            />
          </Suspense>
        )}
      </div>
    </aside>
  );
};
