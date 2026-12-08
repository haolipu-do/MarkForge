/**
 * @file src/App.tsx
 * @description 应用主界面容器，编排顶部标题栏、侧边栏、标签页、核心编辑器、状态栏、幻灯片演示及全局模态框
 * @module 应用主框架模块
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Minimize2, FilePlus2, FolderOpen, FileUp, Clock } from 'lucide-react';
import { Header } from './components/Header';
import { Tabs } from './components/Tabs';
import { Sidebar, type SidebarTabType } from './components/Sidebar';
import { Editor, EditorMode } from './components/Editor';
import { TxtViewer } from './components/TxtViewer';
import { SlideViewer } from './components/SlideViewer';
import { isPlainTextFile } from './utils/fileTypes';
import { StatusBar } from './components/StatusBar';
import { Installer } from './components/Installer';
import { SaveConfirmModal } from './components/SaveConfirmModal';
import { QuickOpenModal, type PaletteCommand } from './components/QuickOpenModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { ReleaseNotesModal } from './components/ReleaseNotesModal';
import { AboutModal } from './components/AboutModal';
import { FileActionModal } from './components/FileActionModal';
import { ImagePreviewModal } from './components/ImagePreviewModal';
import { PublishModal } from './components/PublishModal';
import { KnowledgeGraphModal } from './components/KnowledgeGraphModal';
import { SyncCenterModal } from './components/SyncCenterModal';
import { applyLineEnding, detectLineEnding, useTabs } from './hooks/useTabs';
import { useWorkspace } from './hooks/useWorkspace';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { getDocumentBaseHref, renderMarkdownForExport } from './utils/exportRenderer';
import { scrollAndHighlightInEditor } from './components/sidebar/SearchPanel';
import {
  addRecentFile,
  loadSessionSnapshot,
  saveSessionSnapshot,
  type RecentFileEntry,
} from './utils/sessionStorage';
import type { TabItem } from './components/Tabs';

export const App: React.FC = () => {
  const [isInstaller, setIsInstaller] = useState(() => window.location.hash.includes('installer'));
  const initialSessionRef = useRef(isInstaller ? null : loadSessionSnapshot());
  const sessionRestoredRef = useRef(isInstaller);

  useEffect(() => {
    window.electronAPI?.installer?.isInstallerMode?.().then((mode) => {
      if (mode) setIsInstaller(true);
    });
  }, []);

  // 昼夜主题状态
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('markforge-theme') as 'light' | 'dark') || 'dark';
  });

  // 布局与界面弹窗状态
  const [isZenMode, setIsZenMode] = useState(false);
  const [isSlideMode, setIsSlideMode] = useState(false);
  const [isTypewriterMode, setIsTypewriterMode] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState(false);
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isReleaseNotesOpen, setIsReleaseNotesOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [publishModal, setPublishModal] = useState<{ isOpen: boolean; initialTab: 'rich' | 'cards' }>({
    isOpen: false,
    initialTab: 'rich',
  });
  const [isGraphOpen, setIsGraphOpen] = useState(false);
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [previewImagePath, setPreviewImagePath] = useState<string | null>(null);
  const [lineEnding, setLineEnding] = useState<'CRLF' | 'LF'>('CRLF');
  const [sidebarOpen, setSidebarOpen] = useState(() => initialSessionRef.current?.sidebarOpen ?? true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabType>('files');
  const [searchFocusTrigger, setSearchFocusTrigger] = useState(0);
  const [editorMode, setEditorMode] = useState<EditorMode>(() => initialSessionRef.current?.editorMode ?? 'wysiwyg');
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => initialSessionRef.current?.recentFiles ?? []);
  const [isDevToolsOpen, setIsDevToolsOpen] = useState(false);
  const [stats, setStats] = useState({ words: 0, chars: 0, readTime: 1 });
  const [, setHeadings] = useState<{ level: number; text: string; id: string }[]>([]);

  const handleRecordRecentFile = useCallback((filePath: string) => {
    setRecentFiles(prev => addRecentFile(prev, filePath));
  }, []);

  // 解耦标签页与工作区状态 Hooks（通过 ref 衔接以避免循环依赖）
  const refreshFolderRef = useRef<() => void>();
  const {
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    activeTab,
    activeTabScrollTop,
    pendingClose,
    pendingTab,
    handleScrollChange,
    handleContentChange,
    handleSelectTab,
    handleCloseTab,
    handleNewTab,
    handleOpenFile,
    handleSaveFile,
    handleSaveFileAs,
    openFileByPath,
    handleReloadTabEncoding,
    handleConvertTxtToMarkdown,
    handleTryCloseApp,
    handleModalCancel,
    handleModalDiscard,
    handleModalSave,
  } = useTabs({
    onRefreshFolder: () => refreshFolderRef.current?.(),
    lineEnding,
    onLineEndingDetected: setLineEnding,
    onPreviewImage: setPreviewImagePath,
    onFileOpened: handleRecordRecentFile,
  });

  const {
    folderPath,
    setFolderPath,
    fileTree,
    setFileTree,
    fileActionState,
    closeFileActionModal,
    handleRefreshFolder,
    handleLoadFolderChildren,
    handleOpenFolder,
    handleOpenFileFromTree,
    handleCreateFileInFolder,
    handleOpenNewDocModal,
    handleCreateFolderInDir,
    handleDeleteItem,
    handleRenameItem,
    handleFileActionConfirm,
  } = useWorkspace({
    openFileByPath,
    onPreviewImage: setPreviewImagePath,
    setTabs,
    setSidebarOpen,
    onCreateTab: handleNewTab,
  });

  refreshFolderRef.current = handleRefreshFolder;

  // 启动时协调外部传入文件与历史会话恢复：若直接双击打开文件，仅展示该文件而不加载欢迎页或历史标签页
  useEffect(() => {
    if (isInstaller || sessionRestoredRef.current) return;

    let cancelled = false;
    (async () => {
      try {
        const startupFile = await window.electronAPI?.getInitialFile?.();
        const saved = initialSessionRef.current;

        if (startupFile) {
          if (saved?.folderPath && window.electronAPI?.readDir) {
            try {
              const tree = await window.electronAPI.readDir(saved.folderPath);
              if (!cancelled && tree) {
                setFolderPath(saved.folderPath);
                setFileTree(tree);
              }
            } catch {}
          }
          if (!cancelled) {
            await openFileByPath(startupFile, { replaceWelcome: true });
          }
          return;
        }

        if (!saved) return;

        if (saved.folderPath && window.electronAPI?.readDir) {
          try {
            const tree = await window.electronAPI.readDir(saved.folderPath);
            if (!cancelled && tree) {
              setFolderPath(saved.folderPath);
              setFileTree(tree);
            }
          } catch {}
        }

        if (saved.tabs.length > 0) {
          const restored: TabItem[] = [];
          for (const t of saved.tabs) {
            if (t.path && !t.isDirty) {
              try {
                if (isPlainTextFile(t.path) && window.electronAPI?.readFileWithEncoding) {
                  const decoded = await window.electronAPI.readFileWithEncoding(t.path);
                  if (decoded && typeof decoded.content === 'string') {
                    restored.push({
                      id: t.id,
                      name: t.name,
                      path: t.path,
                      content: decoded.content,
                      isDirty: false,
                      encoding: decoded.encoding,
                    });
                  }
                } else {
                  const diskContent = await window.electronAPI?.readFile(t.path);
                  if (typeof diskContent === 'string') {
                    restored.push({ id: t.id, name: t.name, path: t.path, content: diskContent, isDirty: false });
                  }
                }
              } catch {
                // 磁盘上的文件已不存在
              }
            } else if (typeof t.content === 'string') {
              restored.push({
                id: t.id,
                name: t.name,
                path: t.path,
                content: t.content,
                isDirty: Boolean(t.isDirty),
              });
            }
          }

          if (!cancelled && restored.length > 0) {
            setTabs(prev => {
              const onlyPristineWelcome =
                prev.length === 1 && prev[0].id === 'tab-welcome' && !prev[0].isDirty && !prev[0].path;
              if (!onlyPristineWelcome) {
                const existingPaths = new Set(prev.map(x => x.path?.toLowerCase()).filter(Boolean));
                const merged = restored.filter(x => !x.path || !existingPaths.has(x.path.toLowerCase()));
                return [...merged, ...prev];
              }
              const targetId = restored.some(x => x.id === saved.activeTabId) ? saved.activeTabId : restored[0].id;
              setActiveTabId(targetId);
              const active = restored.find(x => x.id === targetId) || restored[0];
              if (active) setLineEnding(detectLineEnding(active.content));
              return restored;
            });
          }
        }
      } finally {
        if (!cancelled) {
          sessionRestoredRef.current = true;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isInstaller, openFileByPath, setActiveTabId, setFileTree, setFolderPath, setTabs]);

  // 防抖持久化工作区会话现场与草稿内容
  useEffect(() => {
    if (isInstaller || !sessionRestoredRef.current) return;
    const timer = setTimeout(() => {
      saveSessionSnapshot({
        version: 1,
        folderPath,
        activeTabId,
        sidebarOpen,
        editorMode,
        tabs,
        recentFiles,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [isInstaller, folderPath, activeTabId, sidebarOpen, editorMode, tabs, recentFiles]);

  const handleOpenWorkspaceMatch = useCallback(
    async (filePath: string, lineText: string, query: string) => {
      await openFileByPath(filePath);
      setTimeout(() => {
        const el =
          Array.from(document.querySelectorAll<HTMLElement>('.vditor-reset')).find(node => node.clientHeight > 0) ||
          document.querySelector<HTMLElement>('.vditor-sv') ||
          document.querySelector<HTMLElement>('.mf-txt-lines');
        scrollAndHighlightInEditor(el, lineText, query);
      }, 180);
    },
    [openFileByPath]
  );

  // 向 Electron 主进程同步当前活动文档与工作区目录上下文，用于相对路径本地图片渲染
  useEffect(() => {
    window.electronAPI?.setWorkspaceContext?.({
      docPath: activeTab?.path || null,
      workspacePath: folderPath,
    });
  }, [activeTab?.path, folderPath]);

  // 从 Electron 主进程同步开发者工具 (DevTools) 开关状态
  useEffect(() => {
    window.electronAPI?.isDevToolsOpened?.().then(open => {
      if (typeof open === 'boolean') setIsDevToolsOpen(open);
    });
    const cleanup = window.electronAPI?.onDevToolsChanged?.((open) => {
      setIsDevToolsOpen(open);
    });
    return () => cleanup?.();
  }, []);

  // 监听编辑器右键菜单派发的本地搜索事件
  useEffect(() => {
    const handleLocalSearch = () => {
      setSidebarOpen(true);
      setSidebarTab('search');
      setSearchFocusTrigger(Date.now());
    };
    window.addEventListener('markforge-local-search', handleLocalSearch);
    return () => window.removeEventListener('markforge-local-search', handleLocalSearch);
  }, []);

  const handleOpenPublish = useCallback((tab: 'rich' | 'cards' = 'rich') => {
    setPublishModal({ isOpen: true, initialTab: tab });
  }, []);

  const handleCreateWikiNote = useCallback(
    async (targetName: string) => {
      const cleanName = targetName.trim().replace(/[\\/:*?"<>|]/g, '-');
      if (!cleanName) return;
      const fileName = /\.(md|markdown)$/i.test(cleanName) ? cleanName : `${cleanName}.md`;
      const baseDir =
        folderPath ||
        (activeTab?.path ? activeTab.path.replace(/[\\/][^\\/]+$/, '') : null);
      if (!baseDir || !window.electronAPI?.createFile) {
        alert('请先打开工作区文件夹或保存当前文档，再创建双链笔记。');
        return;
      }
      const res = await window.electronAPI.createFile(baseDir, fileName);
      if (res?.path) {
        await openFileByPath(res.path);
        handleRefreshFolder();
      } else {
        alert(`无法创建笔记「${fileName}」（文件可能已存在或路径无权限）。`);
      }
    },
    [folderPath, activeTab?.path, openFileByPath, handleRefreshFolder]
  );

  const handleSetEditorMode = useCallback((mode: EditorMode) => {
    setEditorMode(mode);
    window.dispatchEvent(new CustomEvent('markforge-set-editor-mode', { detail: { mode } }));
  }, []);

  const handleToggleSourceMode = useCallback(() => {
    window.dispatchEvent(new CustomEvent('markforge-set-editor-mode', { detail: { mode: 'toggle-source' } }));
  }, []);

  const handleToggleDevTools = useCallback(async () => {
    const res = await window.electronAPI?.toggleDevTools?.();
    if (typeof res === 'boolean') setIsDevToolsOpen(res);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('markforge-theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const res = await window.electronAPI?.setAlwaysOnTop(!isAlwaysOnTop);
    if (typeof res === 'boolean') setIsAlwaysOnTop(res);
    else setIsAlwaysOnTop(prev => !prev);
  }, [isAlwaysOnTop]);

  const handleOpenOutline = useCallback(() => {
    setSidebarOpen(true);
    setSidebarTab('outline');
  }, []);

  const handleRevealInExplorer = useCallback(() => {
    if (activeTab?.path) window.electronAPI?.showItemInFolder(activeTab.path);
    else if (folderPath) window.electronAPI?.showItemInFolder(folderPath);
  }, [activeTab?.path, folderPath]);

  const baseDocTitle = activeTab?.name.replace(/\.(md|markdown|txt|log)$/i, '') || '未命名';

  useEffect(() => {
    if (!activeTab) {
      setStats({ words: 0, chars: 0, readTime: 0 });
      setHeadings([]);
    }
  }, [activeTab]);
  const handleExportPDF = async () => {
    if (!activeTab) return;
    const htmlContent = await renderMarkdownForExport(activeTab.content, 'light');
    await window.electronAPI?.exportPDF(baseDocTitle, {
      htmlContent,
      theme: 'light',
      baseHref: getDocumentBaseHref(activeTab.path),
    });
  };
  const handleExportHTML = async () => {
    if (!activeTab) return;
    const htmlContent = await renderMarkdownForExport(activeTab.content, theme);
    await window.electronAPI?.exportHTML(baseDocTitle, htmlContent, {
      theme,
      baseHref: getDocumentBaseHref(activeTab.path),
    });
  };
  const handleExportImage = async () => {
    if (!activeTab) return;
    const htmlContent = await renderMarkdownForExport(activeTab.content, theme);
    await window.electronAPI?.exportImage(baseDocTitle, {
      htmlContent,
      theme,
      baseHref: getDocumentBaseHref(activeTab.path),
    });
  };
  const handleExportText = (ext: string) =>
    activeTab && window.electronAPI?.exportText(baseDocTitle, applyLineEnding(activeTab.content, lineEnding), ext);

  const handleToggleLineEnding = useCallback(() => {
    setLineEnding(prev => (prev === 'CRLF' ? 'LF' : 'CRLF'));
    if (activeTab?.path) {
      setTabs(prev => prev.map(t => (t.id === activeTab.id ? { ...t, isDirty: true } : t)));
    }
  }, [activeTab?.id, activeTab?.path, setTabs]);

  const paletteCommands: PaletteCommand[] = React.useMemo(
    () => [
      { id: 'cmd-new', category: '文件', label: '新建文档', shortcut: 'Ctrl+N', onExecute: handleOpenNewDocModal },
      { id: 'cmd-open', category: '文件', label: '打开文件...', shortcut: 'Ctrl+O', onExecute: handleOpenFile },
      { id: 'cmd-folder', category: '文件', label: '打开知识库文件夹...', shortcut: 'Ctrl+Shift+O', onExecute: handleOpenFolder },
      { id: 'cmd-save', category: '文件', label: '保存当前文档', shortcut: 'Ctrl+S', onExecute: handleSaveFile },
      { id: 'cmd-save-as', category: '文件', label: '另存为...', shortcut: 'Ctrl+Shift+S', onExecute: handleSaveFileAs },
      { id: 'cmd-reveal', category: '文件', label: '在资源管理器中显示', onExecute: handleRevealInExplorer },
      { id: 'cmd-exp-pdf', category: '导出', label: '导出为纯净 PDF 文档', onExecute: handleExportPDF },
      { id: 'cmd-exp-html', category: '导出', label: '导出为离线主题化 HTML 网页', onExecute: handleExportHTML },
      { id: 'cmd-exp-img', category: '导出', label: '导出为全文档长图 (PNG)', onExecute: handleExportImage },
      { id: 'cmd-exp-md', category: '导出', label: '导出为 Markdown (.md)', onExecute: () => handleExportText('md') },
      { id: 'cmd-exp-txt', category: '导出', label: '导出为纯文本 (.txt)', onExecute: () => handleExportText('txt') },
      { id: 'cmd-pub-rich', category: '导出', label: '公众号 / 知乎富文本排版中心', onExecute: () => handleOpenPublish('rich') },
      { id: 'cmd-pub-cards', category: '导出', label: '生成社交知识卡片 (3:4 / 1:1 PNG)', onExecute: () => handleOpenPublish('cards') },
      { id: 'cmd-mode-wysiwyg', category: '视图', label: '切换为所见即所得模式 (WYSIWYG)', onExecute: () => handleSetEditorMode('wysiwyg') },
      { id: 'cmd-mode-ir', category: '视图', label: '切换为即时渲染模式 (IR)', onExecute: () => handleSetEditorMode('ir') },
      { id: 'cmd-mode-source', category: '视图', label: '切换源代码模式', shortcut: 'Ctrl+/', onExecute: handleToggleSourceMode },
      { id: 'cmd-mode-split', category: '视图', label: '切换为分屏预览模式', onExecute: () => handleSetEditorMode('split') },
      { id: 'cmd-theme', category: '视图', label: '切换深/浅昼夜主题', shortcut: 'Ctrl+Shift+L', onExecute: handleToggleTheme },
      { id: 'cmd-zen', category: '视图', label: '切换沉浸式禅模式', shortcut: 'F11', onExecute: () => setIsZenMode(prev => !prev) },
      { id: 'cmd-slide', category: '视图', label: '开启/退出幻灯片演示模式', shortcut: 'Ctrl+Shift+P', onExecute: () => setIsSlideMode(prev => !prev) },
      { id: 'cmd-typewriter', category: '视图', label: '切换打字机模式（光标居中）', onExecute: () => setIsTypewriterMode(prev => !prev) },
      { id: 'cmd-focus', category: '视图', label: '切换专注模式（聚焦当前段落）', onExecute: () => setIsFocusMode(prev => !prev) },
      { id: 'cmd-top', category: '视图', label: '切换窗口置顶显示', shortcut: 'Ctrl+Shift+T', onExecute: handleToggleAlwaysOnTop },
      { id: 'cmd-outline', category: '导航', label: '打开侧边栏文档大纲', shortcut: 'Ctrl+Alt+O', onExecute: handleOpenOutline },
      {
        id: 'cmd-search',
        category: '导航',
        label: '打开侧栏工作区全文检索',
        shortcut: 'Ctrl+Shift+F',
        onExecute: () => {
          setSidebarOpen(true);
          setSidebarTab('search');
          setSearchFocusTrigger(Date.now());
        },
      },
      {
        id: 'cmd-links',
        category: '导航',
        label: '打开侧栏双向链接与出链面板',
        onExecute: () => {
          setSidebarOpen(true);
          setSidebarTab('links');
        },
      },
      { id: 'cmd-graph', category: '工具', label: '打开双链知识图谱 (Knowledge Graph)', onExecute: () => setIsGraphOpen(true) },
      { id: 'cmd-sync', category: '工具', label: '打开 Git / WebDAV 同步中心', onExecute: () => setIsSyncOpen(true) },
      { id: 'cmd-shortcuts', category: '帮助', label: '查看快捷键速查手册', shortcut: 'F1', onExecute: () => setIsShortcutsOpen(true) },
      { id: 'cmd-release', category: '帮助', label: '查看版本更新日志', onExecute: () => setIsReleaseNotesOpen(true) },
      { id: 'cmd-devtools', category: '帮助', label: '切换开发者模式 (DevTools)', shortcut: 'F12', onExecute: handleToggleDevTools },
    ],
    [
      handleOpenNewDocModal,
      handleOpenFile,
      handleOpenFolder,
      handleSaveFile,
      handleSaveFileAs,
      handleRevealInExplorer,
      handleOpenPublish,
      handleSetEditorMode,
      handleToggleSourceMode,
      handleToggleTheme,
      handleToggleAlwaysOnTop,
      handleOpenOutline,
      handleToggleDevTools,
      activeTab,
      theme,
      lineEnding,
    ]
  );

  useGlobalShortcuts({
    activeTabId,
    isSlideMode,
    setIsSlideMode,
    isZenMode,
    setIsZenMode,
    setSidebarOpen,
    setSidebarTab,
    setSearchFocusTrigger,
    setIsQuickOpen,
    setIsShortcutsOpen,
    onSaveFile: handleSaveFile,
    onSaveFileAs: handleSaveFileAs,
    onOpenFile: handleOpenFile,
    onOpenFolder: handleOpenFolder,
    onNewTab: handleOpenNewDocModal,
    onCloseTab: handleCloseTab,
    onToggleTheme: handleToggleTheme,
    onOpenOutline: handleOpenOutline,
    onToggleAlwaysOnTop: handleToggleAlwaysOnTop,
  });

  if (isInstaller) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-transparent select-none p-2">
        <Installer />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg-canvas)]">
      {!isZenMode && (
        <Header
          currentFileName={activeTab?.name || 'MarkForge'}
          isDirty={!!activeTab?.isDirty}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          isZenMode={isZenMode}
          onToggleZenMode={() => setIsZenMode(prev => !prev)}
          isSlideMode={isSlideMode}
          onToggleSlideMode={() => setIsSlideMode(prev => !prev)}
          isTypewriterMode={isTypewriterMode}
          onToggleTypewriterMode={() => setIsTypewriterMode(prev => !prev)}
          isFocusMode={isFocusMode}
          onToggleFocusMode={() => setIsFocusMode(prev => !prev)}
          isAlwaysOnTop={isAlwaysOnTop}
          onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
          onNewFile={handleOpenNewDocModal}
          onOpenFile={handleOpenFile}
          onOpenFolder={handleOpenFolder}
          onQuickOpen={() => setIsQuickOpen(true)}
          onSaveFile={handleSaveFile}
          onSaveFileAs={handleSaveFileAs}
          onExportPDF={handleExportPDF}
          onExportHTML={handleExportHTML}
          onExportImage={handleExportImage}
          onExportText={handleExportText}
          onRevealInExplorer={handleRevealInExplorer}
          onOpenOutline={handleOpenOutline}
          onShowShortcuts={() => setIsShortcutsOpen(true)}
          onShowReleaseNotes={() => setIsReleaseNotesOpen(true)}
          onShowAbout={() => setIsAboutOpen(true)}
          onCloseApp={handleTryCloseApp}
          editorMode={editorMode}
          onSetEditorMode={handleSetEditorMode}
          isDevToolsOpen={isDevToolsOpen}
          onToggleDevTools={handleToggleDevTools}
          onOpenPublish={handleOpenPublish}
          onOpenGraph={() => setIsGraphOpen(true)}
          onOpenSyncCenter={() => setIsSyncOpen(true)}
        />
      )}

      {isZenMode && (
        <div className="fixed top-0 right-5 h-[43px] flex items-center z-50 animate-in fade-in duration-200 pointer-events-none">
          <button
            onClick={() => setIsZenMode(false)}
            className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 hover:bg-zinc-100 text-sky-700 border border-zinc-300 dark:bg-zinc-800/90 dark:hover:bg-zinc-700 dark:text-sky-400 dark:hover:text-white dark:border-zinc-600 shadow-lg text-xs font-semibold backdrop-blur transition-all hover:scale-105 active:scale-95"
            title="退出禅模式 (按 ESC 或 F11)"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>退出禅模式 (ESC)</span>
          </button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {!isZenMode && (
          <Sidebar
            isOpen={sidebarOpen}
            onToggle={() => setSidebarOpen(prev => !prev)}
            folderPath={folderPath}
            fileTree={fileTree}
            onOpenFile={handleOpenFileFromTree}
            onOpenFolder={handleOpenFolder}
            onCreateFile={handleCreateFileInFolder}
            onCreateFolder={handleCreateFolderInDir}
            onDeleteItem={handleDeleteItem}
            onRenameItem={handleRenameItem}
            onRefreshFolder={handleRefreshFolder}
            onLoadFolderChildren={handleLoadFolderChildren}
            onOpenWorkspaceMatch={handleOpenWorkspaceMatch}
            markdownContent={activeTab?.content || ''}
            activeFilePath={activeTab?.path}
            onOpenWikiNote={openFileByPath}
            onCreateWikiNote={handleCreateWikiNote}
            onOpenGraph={() => setIsGraphOpen(true)}
            activeTab={sidebarTab}
            onTabChange={setSidebarTab}
            searchFocusTrigger={searchFocusTrigger}
          />
        )}

        <main className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--bg-canvas)]">
          {!isZenMode && (
            <Tabs
              tabs={tabs}
              activeTabId={activeTabId}
              onSelectTab={handleSelectTab}
              onCloseTab={handleCloseTab}
              onNewTab={handleOpenNewDocModal}
            />
          )}

          <div className="flex-1 relative overflow-hidden min-h-0">
            {!activeTab ? (
              <div className="w-full h-full flex flex-col items-center justify-center px-6 py-10 text-center bg-[var(--bg-canvas)] select-none">
                <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 font-black text-xl mb-4 shadow-sm">
                  M
                </div>
                <h2 className="text-base font-semibold text-[var(--text-heading)]">暂未打开任何文档</h2>
                <p className="text-xs text-[var(--text-muted)] mt-1.5 mb-6 max-w-sm">
                  可新建 Markdown / 纯文本（.txt）文档，或从本地打开已有文件与知识库文件夹。
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mb-8">
                  <button
                    type="button"
                    onClick={handleOpenNewDocModal}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium shadow-sm transition-colors cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>新建文档 (Ctrl+N)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenFile}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-medium transition-colors cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>打开文件 (Ctrl+O)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenFolder}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-subtle)] text-xs font-medium transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>打开文件夹</span>
                  </button>
                </div>

                {recentFiles.length > 0 && (
                  <div className="w-full max-w-md text-left rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/60 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] mb-2 px-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>最近打开</span>
                    </div>
                    <div className="space-y-1">
                      {recentFiles.slice(0, 5).map(entry => (
                        <button
                          key={entry.path}
                          type="button"
                          onClick={() => openFileByPath(entry.path)}
                          className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-xs transition-colors cursor-pointer text-left"
                          title={entry.path}
                        >
                          <span className="truncate font-medium text-[var(--text-primary)]">{entry.name}</span>
                          <span className="truncate text-[10px] text-[var(--text-muted)] max-w-[200px]">{entry.path}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : isPlainTextFile(activeTab.path || activeTab.name) ? (
              <TxtViewer
                key={activeTabId}
                tabId={activeTab.id}
                value={activeTab.content || ''}
                fileName={activeTab.name}
                filePath={activeTab.path}
                isDirty={activeTab.isDirty}
                encoding={activeTab.encoding || 'utf-8'}
                theme={theme}
                initialScrollTop={activeTabScrollTop}
                onScrollChange={handleScrollChange}
                onStatsChange={setStats}
                onChange={handleContentChange}
                onReloadEncoding={enc => handleReloadTabEncoding(activeTab.id, enc)}
                onConvertToMarkdown={() => handleConvertTxtToMarkdown(activeTab.id)}
              />
            ) : (
              <Editor
                key={activeTabId}
                value={activeTab.content || ''}
                onChange={handleContentChange}
                theme={theme}
                initialScrollTop={activeTabScrollTop}
                onScrollChange={handleScrollChange}
                onStatsChange={setStats}
                onHeadingsChange={setHeadings}
                isTypewriterMode={isTypewriterMode}
                isFocusMode={isFocusMode}
                editorMode={editorMode}
                onEditorModeChange={setEditorMode}
                documentPath={activeTab.path}
                workspacePath={folderPath}
                onPreviewImage={setPreviewImagePath}
                fileTree={fileTree}
                onOpenWikiNote={openFileByPath}
              />
            )}
          </div>
        </main>
      </div>

      {!isZenMode && (
        <StatusBar
          stats={stats}
          isSaved={!activeTab?.isDirty}
          lineEnding={lineEnding}
          onToggleLineEnding={handleToggleLineEnding}
          isTypewriterMode={isTypewriterMode}
          isFocusMode={isFocusMode}
          isAlwaysOnTop={isAlwaysOnTop}
          onOpenOutline={handleOpenOutline}
          editorMode={editorMode}
          onToggleSourceMode={handleToggleSourceMode}
          isDevToolsOpen={isDevToolsOpen}
          onToggleDevTools={handleToggleDevTools}
          fileKind={isPlainTextFile(activeTab?.path || activeTab?.name) ? 'txt' : 'markdown'}
          textEncoding={activeTab?.encoding || 'utf-8'}
        />
      )}

      <SlideViewer
        content={activeTab?.content || ''}
        isOpen={isSlideMode}
        onClose={() => setIsSlideMode(false)}
        theme={theme}
      />

      <QuickOpenModal
        isOpen={isQuickOpen}
        onClose={() => setIsQuickOpen(false)}
        fileTree={fileTree}
        onSelectFile={handleOpenFileFromTree}
        activeFilePath={activeTab?.path}
        recentFiles={recentFiles}
        commands={paletteCommands}
      />

      <ShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
      <ReleaseNotesModal isOpen={isReleaseNotesOpen} onClose={() => setIsReleaseNotesOpen(false)} />
      <AboutModal isOpen={isAboutOpen} onClose={() => setIsAboutOpen(false)} />

      <SaveConfirmModal
        isOpen={!!pendingClose && !!pendingTab}
        fileName={pendingTab?.name || '未命名.md'}
        onSave={handleModalSave}
        onDiscard={handleModalDiscard}
        onCancel={handleModalCancel}
      />

      <FileActionModal
        isOpen={fileActionState.isOpen}
        mode={fileActionState.mode}
        targetPath={fileActionState.targetPath}
        defaultName={fileActionState.defaultName}
        itemType={fileActionState.itemType}
        onConfirm={handleFileActionConfirm}
        onClose={closeFileActionModal}
      />

      <ImagePreviewModal
        imagePath={previewImagePath}
        onClose={() => setPreviewImagePath(null)}
      />

      <PublishModal
        isOpen={publishModal.isOpen}
        onClose={() => setPublishModal(prev => ({ ...prev, isOpen: false }))}
        markdown={activeTab?.content || ''}
        docTitle={baseDocTitle}
        docPath={activeTab?.path}
        initialTab={publishModal.initialTab}
      />

      <KnowledgeGraphModal
        isOpen={isGraphOpen}
        onClose={() => setIsGraphOpen(false)}
        folderPath={folderPath}
        activeFilePath={activeTab?.path}
        onSelectNote={openFileByPath}
      />

      <SyncCenterModal
        isOpen={isSyncOpen}
        onClose={() => setIsSyncOpen(false)}
        folderPath={folderPath}
        onRefreshWorkspace={handleRefreshFolder}
      />
    </div>
  );
};
