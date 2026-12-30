/**
 * @file src/App.tsx
 * @description 应用主界面容器，编排顶部标题栏、侧边栏、标签页、核心编辑器、状态栏、幻灯片演示及全局模态框
 * @module 应用主框架模块
 */
import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { Minimize2, FilePlus2, FolderOpen, FileUp, Clock, AlertTriangle, RefreshCw } from 'lucide-react';
import { Header } from './components/Header';
import { Tabs } from './components/Tabs';
import { Sidebar, type SidebarTabType } from './components/Sidebar';
import type { EditorMode } from './components/Editor';
import { getDocumentKind, isDocxFile, isPlainTextFile, isTextViewerFile } from './utils/fileTypes';
import { StatusBar } from './components/StatusBar';
import type { PaletteCommand } from './components/QuickOpenModal';
import { applyLineEnding, detectLineEnding, useTabs } from './hooks/useTabs';
import { useWorkspace } from './hooks/useWorkspace';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import {
  addRecentFile,
  addRecentFolder,
  loadSessionSnapshot,
  saveSessionSnapshot,
  type RecentFileEntry,
} from './utils/sessionStorage';
import { buildDailyNoteInfo } from './utils/noteTemplates';
import type { TabItem } from './components/Tabs';
import type { UpdateStatus } from './components/UpdateModal';
import type { FileItem, UpdateCheckResult, UpdateDownloadProgress } from './types/electron';
import type { MarkdownHeading } from './utils/markdownStats';
import {
  THEME_STYLES,
  THEME_STYLE_STORAGE_KEY,
  getExportPaletteForTheme,
  normalizeThemeStyle,
  type ThemeStyleId,
} from './constants/themes';
import {
  DEFAULT_EDITOR_PREFS,
  ZOOM_STEP,
  applyEditorPrefsToDocument,
  clampZoomPercent,
  loadEditorPrefs,
  saveEditorPrefs,
  type EditorPrefs,
} from './utils/editorPrefs';
import { LiquidGlassLayer } from './themes/liquid-glass';

const Editor = React.lazy(() => import('./components/Editor').then(m => ({ default: m.Editor })));
const TxtViewer = React.lazy(() => import('./components/TxtViewer').then(m => ({ default: m.TxtViewer })));
const DocxViewer = React.lazy(() => import('./modules/docx-viewer').then(m => ({ default: m.DocxViewer })));
const SlideViewer = React.lazy(() => import('./components/SlideViewer').then(m => ({ default: m.SlideViewer })));
const Installer = React.lazy(() => import('./components/Installer').then(m => ({ default: m.Installer })));
const SaveConfirmModal = React.lazy(() => import('./components/SaveConfirmModal').then(m => ({ default: m.SaveConfirmModal })));
const QuickOpenModal = React.lazy(() => import('./components/QuickOpenModal').then(m => ({ default: m.QuickOpenModal })));
const ShortcutsModal = React.lazy(() => import('./components/ShortcutsModal').then(m => ({ default: m.ShortcutsModal })));
const ReleaseNotesModal = React.lazy(() => import('./components/ReleaseNotesModal').then(m => ({ default: m.ReleaseNotesModal })));
const UpdateModal = React.lazy(() => import('./components/UpdateModal').then(m => ({ default: m.UpdateModal })));
const AboutModal = React.lazy(() => import('./components/AboutModal').then(m => ({ default: m.AboutModal })));
const FileActionModal = React.lazy(() => import('./components/FileActionModal').then(m => ({ default: m.FileActionModal })));
const ImagePreviewModal = React.lazy(() => import('./components/ImagePreviewModal').then(m => ({ default: m.ImagePreviewModal })));
const PublishModal = React.lazy(() => import('./components/PublishModal').then(m => ({ default: m.PublishModal })));
const KnowledgeGraphModal = React.lazy(() => import('./components/KnowledgeGraphModal').then(m => ({ default: m.KnowledgeGraphModal })));
const SyncCenterModal = React.lazy(() => import('./components/SyncCenterModal').then(m => ({ default: m.SyncCenterModal })));
const TemplatesModal = React.lazy(() => import('./components/TemplatesModal').then(m => ({ default: m.TemplatesModal })));
const SnapshotModal = React.lazy(() => import('./components/SnapshotModal').then(m => ({ default: m.SnapshotModal })));

let lutePreloaded = false;
function preloadEditorAssets() {
  void import('./components/Editor');
  if (!lutePreloaded && typeof document !== 'undefined') {
    lutePreloaded = true;
    if (!document.querySelector('link[data-mf-preload="lute"]')) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'script';
      link.href = './vditor/dist/js/lute/lute.min.js';
      link.dataset.mfPreload = 'lute';
      document.head.appendChild(link);
    }
  }
}

function preloadTxtViewerAssets() {
  void import('./components/TxtViewer');
}

if (typeof window !== 'undefined' && !window.location.hash.includes('installer')) {
  const startupKind = new URLSearchParams(window.location.search).get('startup');
  if (startupKind === 'md') {
    preloadEditorAssets();
  } else if (startupKind === 'txt' || startupKind === 'json') {
    preloadTxtViewerAssets();
  } else {
    const saved = loadSessionSnapshot();
    const savedActive = saved?.tabs.find(t => t.id === saved.activeTabId) || saved?.tabs[0];
    if (savedActive && isTextViewerFile(savedActive.path || savedActive.name)) {
      preloadTxtViewerAssets();
    } else {
      preloadEditorAssets();
    }
  }
}

const MAX_KEEP_ALIVE_EDITORS = 6;
const MAX_KEEP_ALIVE_CHARS = 2_000_000;

interface KeepAliveEditorSlotProps {
  tabId: string;
  isActive: boolean;
  value: string;
  theme: 'light' | 'dark';
  themeStyle: ThemeStyleId;
  initialScrollTop?: number;
  isTypewriterMode: boolean;
  isFocusMode: boolean;
  editorMode: EditorMode;
  documentPath?: string;
  workspacePath: string | null;
  fileTree: FileItem[];
  onTabChange: (tabId: string, content: string) => void;
  onTabScrollChange: (tabId: string, scrollTop: number) => void;
  onStatsChange: (stats: { words: number; chars: number; readTime: number }) => void;
  onHeadingsChange: (headings: MarkdownHeading[]) => void;
  onEditorModeChange: (mode: EditorMode) => void;
  onPreviewImage: (imagePath: string | null) => void;
  onOpenWikiNote: (filePath: string) => void;
}

const KeepAliveEditorSlot: React.FC<KeepAliveEditorSlotProps> = React.memo(({
  tabId,
  isActive,
  onTabChange,
  onTabScrollChange,
  ...editorProps
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const frozenSizeRef = useRef<{ width: number; height: number } | null>(null);
  const prevActiveRef = useRef(isActive);

  // 切走时冻结隐藏页签的宽高，避免窗口最大化/还原时浏览器同步重排所有隐藏大文档
  if (prevActiveRef.current && !isActive && wrapperRef.current) {
    const rect = wrapperRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      frozenSizeRef.current = { width: Math.round(rect.width), height: Math.round(rect.height) };
    }
  } else if (!prevActiveRef.current && isActive) {
    frozenSizeRef.current = null;
  }
  prevActiveRef.current = isActive;

  const handleChange = useCallback((content: string) => {
    onTabChange(tabId, content);
  }, [tabId, onTabChange]);

  const handleScroll = useCallback((scrollTop: number) => {
    onTabScrollChange(tabId, scrollTop);
  }, [tabId, onTabScrollChange]);

  const frozenStyle =
    !isActive && frozenSizeRef.current
      ? { width: `${frozenSizeRef.current.width}px`, height: `${frozenSizeRef.current.height}px` }
      : undefined;

  return (
    <div
      ref={wrapperRef}
      data-mf-active-editor={isActive ? 'true' : 'false'}
      className={
        isActive
          ? 'relative z-10 flex-1 w-full h-full min-h-0 flex flex-col opacity-100 visible pointer-events-auto'
          : 'absolute top-0 left-0 z-0 flex flex-col opacity-0 invisible pointer-events-none'
      }
      style={frozenStyle}
      aria-hidden={!isActive}
    >
      <Editor
        {...editorProps}
        isActive={isActive}
        onChange={handleChange}
        onScrollChange={handleScroll}
      />
    </div>
  );
});

export const App: React.FC = () => {
  const [isInstaller, setIsInstaller] = useState(() => window.location.hash.includes('installer'));
  const initialSessionRef = useRef(isInstaller ? null : loadSessionSnapshot());
  const sessionRestoredRef = useRef(isInstaller);
  const hasElectronStartup =
    !isInstaller &&
    Boolean(window.electronAPI?.getInitialFileData || window.electronAPI?.getInitialFile);
  const [isStartupResolving, setIsStartupResolving] = useState(() => hasElectronStartup);

  useEffect(() => {
    window.electronAPI?.installer?.isInstallerMode?.().then((mode) => {
      if (mode) setIsInstaller(true);
    });
  }, []);

  // 昼夜主题与显示风格状态
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    return (localStorage.getItem('markforge-theme') as 'light' | 'dark') || 'dark';
  });
  const [themeStyle, setThemeStyle] = useState<ThemeStyleId>(() => {
    return normalizeThemeStyle(localStorage.getItem(THEME_STYLE_STORAGE_KEY));
  });

  useEffect(() => {
    document.documentElement.dataset.mfStyle = themeStyle;
  }, [themeStyle]);

  // 编辑区排版偏好（缩放、阅读宽度、行高）与便携模式状态
  const [editorPrefs, setEditorPrefs] = useState<EditorPrefs>(() => loadEditorPrefs());
  const [isPortable, setIsPortable] = useState(false);

  useEffect(() => {
    applyEditorPrefsToDocument(editorPrefs);
    saveEditorPrefs(editorPrefs);
  }, [editorPrefs]);

  useEffect(() => {
    window.electronAPI?.getPortableInfo?.().then((info) => {
      if (info?.isPortable) setIsPortable(true);
    }).catch(() => {});
  }, []);

  const handleChangeEditorPrefs = useCallback((patch: Partial<EditorPrefs>) => {
    setEditorPrefs(prev => ({
      ...prev,
      ...patch,
      zoomPercent: patch.zoomPercent !== undefined ? clampZoomPercent(patch.zoomPercent) : prev.zoomPercent,
    }));
  }, []);

  const handleResetEditorPrefs = useCallback(() => {
    setEditorPrefs({ ...DEFAULT_EDITOR_PREFS });
  }, []);

  const handleZoomDelta = useCallback((delta: number) => {
    setEditorPrefs(prev => ({
      ...prev,
      zoomPercent: clampZoomPercent(prev.zoomPercent + delta),
    }));
  }, []);

  useEffect(() => {
    const onWheelZoom = (ev: Event) => {
      const delta = (ev as CustomEvent)?.detail?.delta;
      if (typeof delta === 'number') handleZoomDelta(delta);
    };
    window.addEventListener('markforge-editor-zoom', onWheelZoom);
    return () => window.removeEventListener('markforge-editor-zoom', onWheelZoom);
  }, [handleZoomDelta]);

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
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>('idle');
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateDownloadProgress | null>(null);
  const [downloadedUpdatePath, setDownloadedUpdatePath] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const availableUpdateVersion =
    updateResult?.ok && updateResult.hasUpdate ? updateResult.latestVersion || null : null;
  const [publishModal, setPublishModal] = useState<{ isOpen: boolean; initialTab: 'rich' | 'cards' }>({
    isOpen: false,
    initialTab: 'rich',
  });
  const [isGraphOpen, setIsGraphOpen] = useState(false);
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [isSnapshotsOpen, setIsSnapshotsOpen] = useState(false);
  const [previewImagePath, setPreviewImagePath] = useState<string | null>(null);
  const [lineEnding, setLineEnding] = useState<'CRLF' | 'LF'>('CRLF');
  const [sidebarOpen, setSidebarOpen] = useState(() => initialSessionRef.current?.sidebarOpen ?? true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabType>('files');
  const [searchFocusTrigger, setSearchFocusTrigger] = useState(0);
  const [editorMode, setEditorMode] = useState<EditorMode>(() => initialSessionRef.current?.editorMode ?? 'wysiwyg');
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => initialSessionRef.current?.recentFiles ?? []);
  const [recentFolders, setRecentFolders] = useState<string[]>(() => initialSessionRef.current?.recentFolders ?? []);
  const [isDevToolsOpen, setIsDevToolsOpen] = useState(false);
  const [stats, setStats] = useState({ words: 0, chars: 0, readTime: 1 });
  const [headings, setHeadings] = useState<MarkdownHeading[]>([]);
  const [cachedMdTabIds, setCachedMdTabIds] = useState<string[]>([]);
  const mdLruOrderRef = useRef<string[]>([]);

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
    handleTabScrollChange,
    handleTabContentChange,
    handleSelectTab,
    handleCloseTab,
    handleTogglePinTab,
    handleReorderTabs,
    handleCloseOtherTabs,
    handleCloseTabsToRight,
    handleCloseSavedTabs,
    handleReopenClosedTab,
    handleCycleTab,
    closedTabsCount,
    externalChanges,
    handleDismissExternalChange,
    handleReloadExternalTab,
    handleKeepExternalRemovedAsDraft,
    handleNewTab,
    handleNewTabWithContent,
    handleOpenFile,
    handleSaveFile,
    handleSaveFileAs,
    openFileByPath,
    openPreloadedFile,
    restoreWelcomeTab,
    handleReloadTabEncoding,
    handleConvertTxtToMarkdown,
    handleCreateMarkdownCopy,
    handleTryCloseApp,
    handleModalCancel,
    handleModalDiscard,
    handleModalSave,
  } = useTabs({
    deferInitialTab: hasElectronStartup,
    onRefreshFolder: () => refreshFolderRef.current?.(),
    lineEnding,
    onLineEndingDetected: setLineEnding,
    onPreviewImage: setPreviewImagePath,
    onFileOpened: handleRecordRecentFile,
  });

  // 维护 Markdown 编辑区 LRU 保活池（最多保留 6 个已打开页签且控制总字符预算约 200 万，始终至少保留最近 2 个便于秒切对比）：
  // 渲染数组必须保持原有挂载顺序不变，仅在末尾追加新页签或剔除已关闭/淘汰页签，
  // 避免 React 通过 insertBefore/appendChild 移动 DOM 节点导致 Chromium 重置 scrollTop 并触发整树重排！
  useEffect(() => {
    const openMdTabs = tabs.filter(
      t => !isDocxFile(t.path || t.name) && !isTextViewerFile(t.path || t.name)
    );
    const openMdSet = new Set(openMdTabs.map(t => t.id));
    const tabLenMap = new Map(openMdTabs.map(t => [t.id, t.content?.length || 0]));

    const lru = mdLruOrderRef.current.filter(id => openMdSet.has(id));
    if (activeTabId && openMdSet.has(activeTabId)) {
      const idx = lru.indexOf(activeTabId);
      if (idx >= 0) lru.splice(idx, 1);
      lru.push(activeTabId);
    }
    const getTotalChars = (ids: string[]) => ids.reduce((sum, id) => sum + (tabLenMap.get(id) || 0), 0);
    while (
      lru.length > MAX_KEEP_ALIVE_EDITORS ||
      (lru.length > 2 && getTotalChars(lru) > MAX_KEEP_ALIVE_CHARS)
    ) {
      lru.shift();
    }
    mdLruOrderRef.current = lru;

    const keepSet = new Set(lru);
    setCachedMdTabIds((prev) => {
      const next = prev.filter(id => keepSet.has(id));
      for (const id of lru) {
        if (!next.includes(id)) next.push(id);
      }
      if (next.length === prev.length && next.every((id, i) => id === prev[i])) {
        return prev;
      }
      return next;
    });
  }, [activeTabId, tabs]);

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
    handleSwitchFolder,
    handleMoveItem,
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

  // 启动时协调外部传入文件与历史会话恢复：优先秒开外部文件，工作区目录树与后台标签并行/延迟加载
  useEffect(() => {
    if (isInstaller || sessionRestoredRef.current) return;

    let cancelled = false;
    const saved = initialSessionRef.current;

    const loadSavedFolderInBackground = (delayMs: number) => {
      if (!saved?.folderPath || !window.electronAPI?.readDir) return;
      const targetFolder = saved.folderPath;
      const run = () => {
        if (cancelled) return;
        window.electronAPI?.readDir(targetFolder)
          .then(tree => {
            if (!cancelled && tree) {
              setFolderPath(targetFolder);
              setFileTree(tree);
            }
          })
          .catch(() => {});
      };
      if (delayMs > 0) setTimeout(run, delayMs);
      else run();
    };

    (async () => {
      try {
        if (window.electronAPI?.getInitialFileData) {
          const preloaded = await window.electronAPI.getInitialFileData();
          if (preloaded && !cancelled) {
            if (preloaded.isImage) {
              restoreWelcomeTab();
              setPreviewImagePath(preloaded.path);
            } else {
              if (isTextViewerFile(preloaded.path)) {
                preloadTxtViewerAssets();
              } else {
                preloadEditorAssets();
              }
              openPreloadedFile(preloaded, { replaceWelcome: true });
            }
            loadSavedFolderInBackground(120);
            return;
          }
        } else if (window.electronAPI?.getInitialFile) {
          const startupFile = await window.electronAPI.getInitialFile();
          if (startupFile && !cancelled) {
            await openFileByPath(startupFile, { replaceWelcome: true });
            loadSavedFolderInBackground(120);
            return;
          }
        }

        // 无外部直接打开文件时，先异步发起工作区目录扫描（不阻塞标签页内容恢复）
        loadSavedFolderInBackground(0);

        if (!saved || saved.tabs.length === 0) {
          if (!cancelled) restoreWelcomeTab();
          return;
        }

        const readSavedTab = async (t: {
          id: string;
          name: string;
          path?: string;
          content?: string;
          isDirty?: boolean;
          pinned?: boolean;
        }): Promise<TabItem | null> => {
          if (t.path && !t.isDirty) {
            try {
              if (isDocxFile(t.path)) {
                return { id: t.id, name: t.name, path: t.path, content: '', isDirty: false, pinned: t.pinned };
              }
              if (isTextViewerFile(t.path) && window.electronAPI?.readFileWithEncoding) {
                const decoded = await window.electronAPI.readFileWithEncoding(t.path);
                if (decoded && typeof decoded.content === 'string') {
                  return {
                    id: t.id,
                    name: t.name,
                    path: t.path,
                    content: decoded.content,
                    isDirty: false,
                    pinned: t.pinned,
                    encoding: decoded.encoding,
                  };
                }
              } else {
                const diskContent = await window.electronAPI?.readFile(t.path);
                if (typeof diskContent === 'string') {
                  return { id: t.id, name: t.name, path: t.path, content: diskContent, isDirty: false, pinned: t.pinned };
                }
              }
            } catch {
              // 磁盘上的文件已不存在
            }
            return null;
          }
          if (typeof t.content === 'string') {
            return {
              id: t.id,
              name: t.name,
              path: t.path,
              content: t.content,
              isDirty: Boolean(t.isDirty),
              pinned: t.pinned,
            };
          }
          return null;
        };

        // 优先仅读取并立即可视化当前活动标签页，后台标签页随后并行水合，消除多标签启动串行等待
        const preferredIdx = Math.max(
          0,
          saved.tabs.findIndex(x => x.id === saved.activeTabId)
        );
        const primarySaved = saved.tabs[preferredIdx];
        const primaryTab = primarySaved ? await readSavedTab(primarySaved) : null;
        if (cancelled) return;

        if (primaryTab) {
          setLineEnding(detectLineEnding(primaryTab.content));
          setTabs(prev => {
            const onlyEmptyOrWelcome =
              prev.length === 0 ||
              (prev.length === 1 && prev[0].id === 'tab-welcome' && !prev[0].isDirty && !prev[0].path);
            if (!onlyEmptyOrWelcome) return prev;
            setActiveTabId(primaryTab.id);
            return [primaryTab];
          });
          sessionRestoredRef.current = true;
          setIsStartupResolving(false);

          const otherSaved = saved.tabs.filter((_, idx) => idx !== preferredIdx);
          if (otherSaved.length > 0) {
            void Promise.all(otherSaved.map(readSavedTab)).then((restOthers) => {
              if (cancelled) return;
              const validOthers = restOthers.filter((item): item is TabItem => item !== null);
              if (validOthers.length === 0) return;
              setTabs(prev => {
                const existingIds = new Set(prev.map(x => x.id));
                const existingPaths = new Set(prev.map(x => x.path?.toLowerCase()).filter(Boolean));
                const additions = validOthers.filter(
                  x => !existingIds.has(x.id) && (!x.path || !existingPaths.has(x.path.toLowerCase()))
                );
                if (additions.length === 0) return prev;
                const beforePrimary = additions.filter(item => {
                  const origIdx = saved.tabs.findIndex(st => st.id === item.id);
                  return origIdx >= 0 && origIdx < preferredIdx;
                });
                const afterPrimary = additions.filter(item => !beforePrimary.includes(item));
                return [...beforePrimary, ...prev, ...afterPrimary];
              });
            });
          }
          return;
        }

        // 若原活动标签页文件已不存在，则回退并行读取其余历史标签页
        const restoredResults = await Promise.all(
          saved.tabs.filter((_, idx) => idx !== preferredIdx).map(readSavedTab)
        );
        const restored = restoredResults.filter((item): item is TabItem => item !== null);
        if (cancelled) return;

        if (restored.length > 0) {
          setTabs(prev => {
            const onlyEmptyOrWelcome =
              prev.length === 0 ||
              (prev.length === 1 && prev[0].id === 'tab-welcome' && !prev[0].isDirty && !prev[0].path);
            if (!onlyEmptyOrWelcome) {
              const existingPaths = new Set(prev.map(x => x.path?.toLowerCase()).filter(Boolean));
              const merged = restored.filter(x => !x.path || !existingPaths.has(x.path.toLowerCase()));
              return [...merged, ...prev];
            }
            const targetId = restored[0].id;
            setActiveTabId(targetId);
            setLineEnding(detectLineEnding(restored[0].content));
            return restored;
          });
        } else {
          restoreWelcomeTab();
        }
      } finally {
        if (!cancelled) {
          sessionRestoredRef.current = true;
          setIsStartupResolving(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isInstaller, openFileByPath, openPreloadedFile, restoreWelcomeTab, setActiveTabId, setFileTree, setFolderPath, setTabs]);

  // 记录最近打开的工作区目录历史
  useEffect(() => {
    if (!folderPath) return;
    setRecentFolders(prev => addRecentFolder(prev, folderPath));
  }, [folderPath]);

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
        recentFolders,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [isInstaller, folderPath, activeTabId, sidebarOpen, editorMode, tabs, recentFiles, recentFolders]);

  const handleOpenWorkspaceMatch = useCallback(
    async (filePath: string, lineText: string, query: string) => {
      await openFileByPath(filePath);
      const { scrollAndHighlightInEditor } = await import('./components/sidebar/SearchPanel');
      setTimeout(() => {
        const activeScope =
          document.querySelector<HTMLElement>('[data-mf-active-editor="true"]') || document;
        const el =
          Array.from(activeScope.querySelectorAll<HTMLElement>('.vditor-reset')).find(node => node.clientHeight > 0) ||
          Array.from(activeScope.querySelectorAll<HTMLElement>('.vditor-sv')).find(node => node.clientHeight > 0) ||
          document.querySelector<HTMLElement>('.mf-txt-lines');
        scrollAndHighlightInEditor(el, lineText, query);
      }, 180);
    },
    [openFileByPath]
  );

  // 向 Electron 主进程同步当前活动文档与工作区目录上下文，用于相对路径本地图片渲染
  useEffect(() => {
    if (isStartupResolving) return;
    window.electronAPI?.setWorkspaceContext?.({
      docPath: activeTab?.path || null,
      workspacePath: folderPath,
    });
  }, [isStartupResolving, activeTab?.path, folderPath]);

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

  const handleOpenDailyNote = useCallback(async () => {
    const info = buildDailyNoteInfo(new Date());
    if (folderPath && window.electronAPI?.ensureDailyNote) {
      const res = await window.electronAPI.ensureDailyNote(folderPath, info.dirName, info.fileName, info.content);
      if (res?.path) {
        await openFileByPath(res.path);
        if (res.created) handleRefreshFolder();
      }
      return;
    }
    handleNewTabWithContent(info.fileName, info.content);
  }, [folderPath, openFileByPath, handleRefreshFolder, handleNewTabWithContent]);

  const handleRestoreSnapshotContent = useCallback(async (restored: string) => {
    if (!activeTab) return;
    if (activeTab.path) {
      await window.electronAPI?.saveSnapshot?.(activeTab.path, activeTab.content);
    }
    handleTabContentChange(activeTab.id, restored);
  }, [activeTab, handleTabContentChange]);

  const handleAfterWorkspaceReplace = useCallback((changedPaths: string[]) => {
    const changedSet = new Set(changedPaths.map(p => p.toLowerCase()));
    tabs.forEach((tab) => {
      if (tab.path && changedSet.has(tab.path.toLowerCase())) {
        void handleReloadExternalTab(tab.id);
      }
    });
  }, [tabs, handleReloadExternalTab]);

  const handleOpenQuickCapture = useCallback(() => {
    void window.electronAPI?.openQuickCapture?.();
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

  const performUpdateCheck = useCallback(async (opts?: { silent?: boolean }) => {
    const checkFn = window.electronAPI?.checkForUpdates;
    if (!checkFn) {
      if (!opts?.silent) {
        setUpdateStatus('error');
        setUpdateError('当前运行环境不支持应用内检查更新，请在桌面客户端中使用。');
        setIsUpdateModalOpen(true);
      }
      return;
    }

    if (!opts?.silent) {
      setUpdateError(null);
      setUpdateStatus('checking');
    }

    try {
      const res = await checkFn();
      setUpdateResult(res);
      if (!res.ok) {
        if (!opts?.silent) {
          setUpdateError(res.error || '检查更新失败，请稍后重试。');
          setUpdateStatus('error');
        }
        return;
      }
      if (res.hasUpdate) {
        setUpdateError(null);
        setUpdateStatus(prev => (prev === 'downloading' || prev === 'ready' ? prev : 'available'));
      } else if (!opts?.silent) {
        setUpdateError(null);
        setUpdateStatus('up-to-date');
      }
    } catch (err: any) {
      if (!opts?.silent) {
        setUpdateError(err?.message || '检查更新时发生异常，请稍后重试。');
        setUpdateStatus('error');
      }
    }
  }, []);

  const handleOpenCheckUpdates = useCallback(() => {
    setIsUpdateModalOpen(true);
    if (updateStatus === 'downloading' || updateStatus === 'ready' || updateStatus === 'checking') {
      return;
    }
    if (updateStatus === 'available' && updateResult?.hasUpdate) {
      return;
    }
    void performUpdateCheck();
  }, [performUpdateCheck, updateResult?.hasUpdate, updateStatus]);

  const handleStartUpdateDownload = useCallback(async () => {
    const asset = updateResult?.asset;
    const downloadFn = window.electronAPI?.downloadUpdate;
    if (!asset || !downloadFn) return;

    setUpdateError(null);
    setUpdateProgress({ received: 0, total: asset.size, percent: 0, speedBps: 0 });
    setUpdateStatus('downloading');

    try {
      const res = await downloadFn({
        url: asset.downloadUrl,
        fileName: asset.name,
        size: asset.size,
        sha256: asset.sha256,
        isCustomInstaller: asset.isCustomInstaller,
      });
      if (res.cancelled) {
        setUpdateProgress(null);
        setUpdateStatus('available');
        return;
      }
      if (!res.ok || !res.filePath) {
        setUpdateError(res.error || '下载安装包失败，请重试。');
        setUpdateStatus('error');
        return;
      }
      setDownloadedUpdatePath(res.filePath);
      setUpdateStatus('ready');
    } catch (err: any) {
      setUpdateError(err?.message || '下载安装包时发生错误，请重试。');
      setUpdateStatus('error');
    }
  }, [updateResult?.asset]);

  const handleCancelUpdateDownload = useCallback(() => {
    void window.electronAPI?.cancelUpdateDownload?.();
  }, []);

  const handleInstallUpdateNow = useCallback(async () => {
    const res = await window.electronAPI?.installUpdate?.(downloadedUpdatePath || undefined);
    if (res && !res.ok) {
      setUpdateError(res.error || '无法启动安装程序，请打开文件夹手动运行。');
      setUpdateStatus('error');
    }
  }, [downloadedUpdatePath]);

  const handleOpenUpdateFolder = useCallback(() => {
    if (downloadedUpdatePath) {
      window.electronAPI?.showItemInFolder(downloadedUpdatePath);
    }
  }, [downloadedUpdatePath]);

  const handleOpenReleasePage = useCallback(() => {
    void window.electronAPI?.openReleasePage?.(updateResult?.releaseUrl);
  }, [updateResult?.releaseUrl]);

  // 监听主进程推送的下载进度
  useEffect(() => {
    const cleanup = window.electronAPI?.onUpdateDownloadProgress?.((prog) => {
      setUpdateProgress(prog);
    });
    return () => cleanup?.();
  }, []);

  // 启动后延迟静默检查一次更新（有新版本仅在帮助菜单显示提示徽章，不弹窗打扰）
  useEffect(() => {
    if (isInstaller || !window.electronAPI?.checkForUpdates) return;
    const timer = setTimeout(() => {
      void performUpdateCheck({ silent: true });
    }, 5000);
    return () => clearTimeout(timer);
  }, [isInstaller, performUpdateCheck]);

  const handleToggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem('markforge-theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  const handleSetThemeStyle = useCallback((nextStyle: ThemeStyleId) => {
    setThemeStyle(nextStyle);
    localStorage.setItem(THEME_STYLE_STORAGE_KEY, nextStyle);
    document.documentElement.dataset.mfStyle = nextStyle;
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

  const loadDocxBinary = useCallback(async (targetPath: string) => {
    if (!window.electronAPI?.readFileBinary) return null;
    return window.electronAPI.readFileBinary(targetPath);
  }, []);

  const baseDocTitle = activeTab?.name.replace(/\.(md|markdown|txt|log|json|docx?)$/i, '') || '未命名';

  useEffect(() => {
    if (!activeTab) {
      setStats({ words: 0, chars: 0, readTime: 0 });
      setHeadings([]);
    }
  }, [activeTab]);
  const handleExportPDF = async () => {
    if (!activeTab) return;
    const { getDocumentBaseHref, renderMarkdownForExport } = await import('./utils/exportRenderer');
    const htmlContent = await renderMarkdownForExport(activeTab.content, 'light', themeStyle);
    await window.electronAPI?.exportPDF(baseDocTitle, {
      htmlContent,
      theme: 'light',
      themeStyle,
      exportPalette: getExportPaletteForTheme('light', themeStyle),
      baseHref: getDocumentBaseHref(activeTab.path),
    });
  };
  const handleExportHTML = async () => {
    if (!activeTab) return;
    const { getDocumentBaseHref, renderMarkdownForExport } = await import('./utils/exportRenderer');
    const htmlContent = await renderMarkdownForExport(activeTab.content, theme, themeStyle);
    await window.electronAPI?.exportHTML(baseDocTitle, htmlContent, {
      theme,
      themeStyle,
      exportPalette: getExportPaletteForTheme(theme, themeStyle),
      baseHref: getDocumentBaseHref(activeTab.path),
    });
  };
  const handleExportImage = async () => {
    if (!activeTab) return;
    const { getDocumentBaseHref, renderMarkdownForExport } = await import('./utils/exportRenderer');
    const htmlContent = await renderMarkdownForExport(activeTab.content, theme, themeStyle);
    await window.electronAPI?.exportImage(baseDocTitle, {
      htmlContent,
      theme,
      themeStyle,
      exportPalette: getExportPaletteForTheme(theme, themeStyle),
      baseHref: getDocumentBaseHref(activeTab.path),
    });
  };
  const handleExportText = (ext: string) =>
    activeTab && window.electronAPI?.exportText(baseDocTitle, applyLineEnding(activeTab.content, lineEnding), ext);

  const handleToggleLineEnding = useCallback(() => {
    if (isDocxFile(activeTab?.path || activeTab?.name)) return;
    setLineEnding(prev => (prev === 'CRLF' ? 'LF' : 'CRLF'));
    if (activeTab?.path) {
      setTabs(prev => prev.map(t => (t.id === activeTab.id ? { ...t, isDirty: true } : t)));
    }
  }, [activeTab?.id, activeTab?.name, activeTab?.path, setTabs]);

  const paletteCommands: PaletteCommand[] = React.useMemo(
    () => [
      { id: 'cmd-new', category: '文件', label: '新建文档', shortcut: 'Ctrl+N', onExecute: handleOpenNewDocModal },
      { id: 'cmd-template', category: '文件', label: '从模板新建笔记...', onExecute: () => setIsTemplatesOpen(true) },
      { id: 'cmd-daily', category: '文件', label: '打开今日日记 (Daily Note)', onExecute: () => void handleOpenDailyNote() },
      { id: 'cmd-snapshot', category: '文件', label: '查看本地历史快照...', onExecute: () => setIsSnapshotsOpen(true) },
      { id: 'cmd-capture', category: '工具', label: '打开全局速记悬浮窗', shortcut: 'Ctrl+Shift+Space', onExecute: handleOpenQuickCapture },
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
      ...THEME_STYLES.map(styleDef => ({
        id: `cmd-style-${styleDef.id}`,
        category: '视图',
        label: `切换显示风格：${styleDef.name}`,
        onExecute: () => handleSetThemeStyle(styleDef.id),
      })),
      { id: 'cmd-zen', category: '视图', label: '切换沉浸式禅模式', shortcut: 'F11', onExecute: () => setIsZenMode(prev => !prev) },
      { id: 'cmd-slide', category: '视图', label: '开启/退出幻灯片演示模式', shortcut: 'Ctrl+Shift+P', onExecute: () => setIsSlideMode(prev => !prev) },
      { id: 'cmd-typewriter', category: '视图', label: '切换打字机模式（光标居中）', onExecute: () => setIsTypewriterMode(prev => !prev) },
      { id: 'cmd-focus', category: '视图', label: '切换专注模式（聚焦当前段落）', onExecute: () => setIsFocusMode(prev => !prev) },
      { id: 'cmd-top', category: '视图', label: '切换窗口置顶显示', shortcut: 'Ctrl+Shift+T', onExecute: handleToggleAlwaysOnTop },
      { id: 'cmd-zoom-in', category: '视图', label: '放大正文字号 (+10%)', shortcut: 'Ctrl+=', onExecute: () => handleZoomDelta(ZOOM_STEP) },
      { id: 'cmd-zoom-out', category: '视图', label: '缩小正文字号 (-10%)', shortcut: 'Ctrl+-', onExecute: () => handleZoomDelta(-ZOOM_STEP) },
      { id: 'cmd-zoom-reset', category: '视图', label: '重置正文字号与排版为默认', onExecute: handleResetEditorPrefs },
      { id: 'cmd-tab-reopen', category: '文件', label: '重新打开已关闭的标签页', onExecute: () => void handleReopenClosedTab() },
      { id: 'cmd-tab-close-saved', category: '文件', label: '关闭所有已保存标签页', onExecute: handleCloseSavedTabs },
      {
        id: 'cmd-tab-pin',
        category: '文件',
        label: activeTab?.pinned ? '取消固定当前标签页' : '固定当前标签页',
        onExecute: () => activeTab && handleTogglePinTab(activeTab.id),
      },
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
      {
        id: 'cmd-tags',
        category: '导航',
        label: '打开侧栏标签与文档属性面板',
        onExecute: () => {
          setSidebarOpen(true);
          setSidebarTab('tags');
        },
      },
      ...recentFolders.map((fp, i) => ({
        id: `cmd-recent-ws-${i}`,
        category: '工作区',
        label: `切换工作区：${fp.split(/[\\/]/).pop() || fp}`,
        onExecute: () => void handleSwitchFolder(fp),
      })),
      { id: 'cmd-graph', category: '工具', label: '打开双链知识图谱 (Knowledge Graph)', onExecute: () => setIsGraphOpen(true) },
      { id: 'cmd-sync', category: '工具', label: '打开 Git / WebDAV 同步中心', onExecute: () => setIsSyncOpen(true) },
      { id: 'cmd-shortcuts', category: '帮助', label: '查看快捷键速查手册', shortcut: 'F1', onExecute: () => setIsShortcutsOpen(true) },
      { id: 'cmd-release', category: '帮助', label: '查看版本更新日志', onExecute: () => setIsReleaseNotesOpen(true) },
      { id: 'cmd-update', category: '帮助', label: '检查软件更新 (GitHub Releases)', onExecute: handleOpenCheckUpdates },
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
      handleSetThemeStyle,
      handleToggleAlwaysOnTop,
      handleZoomDelta,
      handleResetEditorPrefs,
      handleReopenClosedTab,
      handleCloseSavedTabs,
      handleTogglePinTab,
      handleOpenDailyNote,
      handleOpenQuickCapture,
      handleSwitchFolder,
      recentFolders,
      handleOpenOutline,
      handleOpenCheckUpdates,
      handleToggleDevTools,
      activeTab,
      theme,
      themeStyle,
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
    onCycleTab: handleCycleTab,
    onZoomChange: handleZoomDelta,
  });

  if (isInstaller) {
    return (
      <div className="w-screen h-screen flex items-center justify-center bg-transparent select-none p-2">
        <Suspense fallback={null}>
          <Installer />
        </Suspense>
      </div>
    );
  }

  const activeDocPath = activeTab?.path || activeTab?.name;
  const hasInlineZenExitSlot =
    isZenMode &&
    !isStartupResolving &&
    !!activeTab &&
    (isDocxFile(activeDocPath) || isTextViewerFile(activeDocPath));

  const renderZenExitButton = (inline = false) => (
    <button
      type="button"
      onClick={() => setIsZenMode(false)}
      className={`pointer-events-auto flex items-center gap-1.5 px-3 rounded-full bg-white/95 hover:bg-zinc-100 text-sky-700 border border-zinc-300 dark:bg-zinc-800/90 dark:hover:bg-zinc-700 dark:text-sky-400 dark:hover:text-white dark:border-zinc-600 text-xs font-semibold backdrop-blur transition-all hover:scale-105 active:scale-95 whitespace-nowrap cursor-pointer ${
        inline ? 'py-0.5 shadow-sm' : 'py-1 shadow-lg'
      }`}
      title="退出禅模式 (按 ESC 或 F11)"
    >
      <Minimize2 className="w-3.5 h-3.5 shrink-0" />
      <span>退出禅模式 (ESC)</span>
    </button>
  );

  return (
    <>
      <LiquidGlassLayer themeStyle={themeStyle} theme={theme} />
      <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--bg-canvas)]">
      {!isZenMode && (
        <Header
          currentFileName={activeTab?.name || 'MarkForge'}
          isDirty={!!activeTab?.isDirty}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          themeStyle={themeStyle}
          onSetThemeStyle={handleSetThemeStyle}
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
          onCheckUpdates={handleOpenCheckUpdates}
          availableUpdateVersion={availableUpdateVersion}
          onShowAbout={() => setIsAboutOpen(true)}
          onCloseApp={handleTryCloseApp}
          editorMode={editorMode}
          onSetEditorMode={handleSetEditorMode}
          isDevToolsOpen={isDevToolsOpen}
          onToggleDevTools={handleToggleDevTools}
          onOpenPublish={handleOpenPublish}
          onOpenGraph={() => setIsGraphOpen(true)}
          onOpenSyncCenter={() => setIsSyncOpen(true)}
          onOpenTemplates={() => setIsTemplatesOpen(true)}
          onOpenDailyNote={() => void handleOpenDailyNote()}
          onOpenSnapshots={() => setIsSnapshotsOpen(true)}
          onOpenQuickCapture={handleOpenQuickCapture}
        />
      )}

      {isZenMode && !hasInlineZenExitSlot && (
        <div className="fixed top-0 right-5 h-[43px] flex items-center z-50 animate-in fade-in duration-200 pointer-events-none">
          {renderZenExitButton(false)}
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
            onMoveItem={handleMoveItem}
            recentFolders={recentFolders}
            onSwitchFolder={handleSwitchFolder}
            onOpenWorkspaceMatch={handleOpenWorkspaceMatch}
            onAfterWorkspaceReplace={handleAfterWorkspaceReplace}
            markdownContent={activeTab?.content || ''}
            parsedHeadings={
              activeTab && !isDocxFile(activeTab.path || activeTab.name) && !isTextViewerFile(activeTab.path || activeTab.name)
                ? headings
                : undefined
            }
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
              onOpenFile={handleOpenFile}
              onTogglePinTab={handleTogglePinTab}
              onReorderTabs={handleReorderTabs}
              onCloseOtherTabs={handleCloseOtherTabs}
              onCloseTabsToRight={handleCloseTabsToRight}
              onCloseSavedTabs={handleCloseSavedTabs}
              onReopenClosedTab={() => void handleReopenClosedTab()}
              canReopenClosed={closedTabsCount > 0}
            />
          )}

          {activeTab && externalChanges[activeTab.id] && (
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-1.5 text-xs bg-amber-500/12 border-b border-amber-500/30 text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate">
                  {externalChanges[activeTab.id] === 'removed'
                    ? `「${activeTab.name}」已在磁盘上被外部程序删除或移动。`
                    : activeTab.isDirty
                      ? `「${activeTab.name}」已被外部程序修改，当前标签含未保存更改。`
                      : `「${activeTab.name}」已被外部程序修改，是否重新加载最新内容？`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {externalChanges[activeTab.id] === 'removed' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleKeepExternalRemovedAsDraft(activeTab.id)}
                      className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 font-medium cursor-pointer"
                    >
                      保留为草稿
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCloseTab(activeTab.id)}
                      className="px-2 py-0.5 rounded hover:bg-amber-500/20 cursor-pointer"
                    >
                      关闭标签
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleReloadExternalTab(activeTab.id)}
                      className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 font-medium cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{activeTab.isDirty ? '放弃本地并重载' : '重新加载'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissExternalChange(activeTab.id)}
                      className="px-2 py-0.5 rounded hover:bg-amber-500/20 cursor-pointer"
                    >
                      保留本地
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="flex-1 relative overflow-hidden min-h-0">
            {isStartupResolving ? (
              <div className="w-full h-full bg-[var(--bg-canvas)]" />
            ) : !activeTab ? (
              <div className="w-full h-full flex flex-col items-center justify-center px-6 py-10 text-center bg-[var(--bg-canvas)] select-none">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-light)] border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)] font-black text-xl mb-4 shadow-sm">
                  M
                </div>
                <h2 className="text-base font-semibold text-[var(--text-heading)]">暂未打开任何文档</h2>
                <p className="text-xs text-[var(--text-muted)] mt-1.5 mb-6 max-w-sm">
                  可新建 Markdown / 纯文本（.txt）/ JSON 文档，或从本地打开已有文件与知识库文件夹。
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2.5 mb-8">
                  <button
                    type="button"
                    onClick={handleOpenNewDocModal}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-xs font-medium shadow-sm transition-colors cursor-pointer"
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
            ) : isDocxFile(activeTab.path || activeTab.name) ? (
              <div className="relative z-10 w-full h-full bg-[var(--bg-canvas)]">
                <Suspense fallback={<div className="w-full h-full bg-[var(--bg-canvas)]" />}>
                  <DocxViewer
                    key={activeTabId}
                    fileName={activeTab.name}
                    filePath={activeTab.path}
                    theme={theme}
                    initialScrollTop={activeTabScrollTop}
                    loadBinary={loadDocxBinary}
                    onScrollChange={handleScrollChange}
                    onStatsChange={setStats}
                    onExtractMarkdown={handleCreateMarkdownCopy}
                    toolbarRightSlot={isZenMode ? renderZenExitButton(true) : undefined}
                  />
                </Suspense>
              </div>
            ) : isTextViewerFile(activeTab.path || activeTab.name) ? (
              <div className="relative z-10 w-full h-full bg-[var(--bg-canvas)]">
                <Suspense fallback={<div className="w-full h-full bg-[var(--bg-canvas)]" />}>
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
                    toolbarRightSlot={isZenMode ? renderZenExitButton(true) : undefined}
                  />
                </Suspense>
              </div>
            ) : null}

            {/* Markdown 页签保活容器：切换页签时仅显隐切换，彻底消除 50万+ 字符文档重复解析与重建开销 */}
            {(() => {
              const activeIsMd =
                !!activeTab &&
                !isDocxFile(activeTab.path || activeTab.name) &&
                !isTextViewerFile(activeTab.path || activeTab.name);
              const renderedIds =
                activeIsMd && activeTab && !cachedMdTabIds.includes(activeTab.id)
                  ? [...cachedMdTabIds, activeTab.id]
                  : cachedMdTabIds;
              if (renderedIds.length === 0) return null;
              return (
                <Suspense fallback={<div className="w-full h-full bg-[var(--bg-canvas)]" />}>
                  {renderedIds.map((tabId) => {
                    const tab = tabs.find(t => t.id === tabId);
                    if (!tab || isDocxFile(tab.path || tab.name) || isTextViewerFile(tab.path || tab.name)) {
                      return null;
                    }
                    const isTabActive = activeIsMd && tab.id === activeTabId;
                    return (
                      <KeepAliveEditorSlot
                        key={tab.id}
                        tabId={tab.id}
                        isActive={isTabActive}
                        value={tab.content || ''}
                        theme={theme}
                        themeStyle={themeStyle}
                        initialScrollTop={isTabActive ? activeTabScrollTop : 0}
                        isTypewriterMode={isTypewriterMode}
                        isFocusMode={isFocusMode}
                        editorMode={editorMode}
                        documentPath={tab.path}
                        workspacePath={folderPath}
                        fileTree={fileTree}
                        onTabChange={handleTabContentChange}
                        onTabScrollChange={handleTabScrollChange}
                        onStatsChange={setStats}
                        onHeadingsChange={setHeadings}
                        onEditorModeChange={setEditorMode}
                        onPreviewImage={setPreviewImagePath}
                        onOpenWikiNote={openFileByPath}
                      />
                    );
                  })}
                </Suspense>
              );
            })()}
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
          fileKind={getDocumentKind(activeTab?.path || activeTab?.name)}
          textEncoding={activeTab?.encoding || 'utf-8'}
          editorPrefs={editorPrefs}
          onChangeEditorPrefs={handleChangeEditorPrefs}
          onResetEditorPrefs={handleResetEditorPrefs}
          isPortable={isPortable}
        />
      )}

      {isSlideMode && (
        <Suspense fallback={null}>
          <SlideViewer
            content={activeTab?.content || ''}
            isOpen={isSlideMode}
            onClose={() => setIsSlideMode(false)}
            theme={theme}
            themeStyle={themeStyle}
          />
        </Suspense>
      )}

      {isQuickOpen && (
        <Suspense fallback={null}>
          <QuickOpenModal
            isOpen={isQuickOpen}
            onClose={() => setIsQuickOpen(false)}
            fileTree={fileTree}
            onSelectFile={handleOpenFileFromTree}
            activeFilePath={activeTab?.path}
            recentFiles={recentFiles}
            commands={paletteCommands}
          />
        </Suspense>
      )}

      {isShortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
        </Suspense>
      )}
      {isReleaseNotesOpen && (
        <Suspense fallback={null}>
          <ReleaseNotesModal isOpen={isReleaseNotesOpen} onClose={() => setIsReleaseNotesOpen(false)} />
        </Suspense>
      )}
      {isUpdateModalOpen && (
        <Suspense fallback={null}>
          <UpdateModal
            isOpen={isUpdateModalOpen}
            onClose={() => setIsUpdateModalOpen(false)}
            status={updateStatus}
            result={updateResult}
            progress={updateProgress}
            downloadedFilePath={downloadedUpdatePath}
            errorMessage={updateError}
            hasDirtyTabs={tabs.some(t => t.isDirty)}
            onCheckAgain={() => void performUpdateCheck()}
            onStartDownload={() => void handleStartUpdateDownload()}
            onCancelDownload={handleCancelUpdateDownload}
            onInstallNow={() => void handleInstallUpdateNow()}
            onOpenFolder={handleOpenUpdateFolder}
            onOpenReleasePage={handleOpenReleasePage}
          />
        </Suspense>
      )}
      {isAboutOpen && (
        <Suspense fallback={null}>
          <AboutModal isOpen={isAboutOpen} onClose={() => setIsAboutOpen(false)} />
        </Suspense>
      )}

      {!!pendingClose && !!pendingTab && (
        <Suspense fallback={null}>
          <SaveConfirmModal
            isOpen={!!pendingClose && !!pendingTab}
            fileName={pendingTab?.name || '未命名.md'}
            onSave={handleModalSave}
            onDiscard={handleModalDiscard}
            onCancel={handleModalCancel}
          />
        </Suspense>
      )}

      {fileActionState.isOpen && (
        <Suspense fallback={null}>
          <FileActionModal
            isOpen={fileActionState.isOpen}
            mode={fileActionState.mode}
            targetPath={fileActionState.targetPath}
            defaultName={fileActionState.defaultName}
            itemType={fileActionState.itemType}
            onConfirm={handleFileActionConfirm}
            onClose={closeFileActionModal}
          />
        </Suspense>
      )}

      {!!previewImagePath && (
        <Suspense fallback={null}>
          <ImagePreviewModal
            imagePath={previewImagePath}
            onClose={() => setPreviewImagePath(null)}
          />
        </Suspense>
      )}

      {publishModal.isOpen && (
        <Suspense fallback={null}>
          <PublishModal
            isOpen={publishModal.isOpen}
            onClose={() => setPublishModal(prev => ({ ...prev, isOpen: false }))}
            markdown={activeTab?.content || ''}
            docTitle={baseDocTitle}
            docPath={activeTab?.path}
            initialTab={publishModal.initialTab}
          />
        </Suspense>
      )}

      {isGraphOpen && (
        <Suspense fallback={null}>
          <KnowledgeGraphModal
            isOpen={isGraphOpen}
            onClose={() => setIsGraphOpen(false)}
            folderPath={folderPath}
            activeFilePath={activeTab?.path}
            onSelectNote={openFileByPath}
          />
        </Suspense>
      )}

      {isSyncOpen && (
        <Suspense fallback={null}>
          <SyncCenterModal
            isOpen={isSyncOpen}
            onClose={() => setIsSyncOpen(false)}
            folderPath={folderPath}
            onRefreshWorkspace={handleRefreshFolder}
          />
        </Suspense>
      )}

      {isTemplatesOpen && (
        <Suspense fallback={null}>
          <TemplatesModal
            isOpen={isTemplatesOpen}
            onClose={() => setIsTemplatesOpen(false)}
            folderPath={folderPath}
            onCreateFromTemplate={handleNewTabWithContent}
          />
        </Suspense>
      )}

      {isSnapshotsOpen && (
        <Suspense fallback={null}>
          <SnapshotModal
            isOpen={isSnapshotsOpen}
            onClose={() => setIsSnapshotsOpen(false)}
            filePath={activeTab?.path}
            fileName={activeTab?.name || '未命名.md'}
            onRestoreContent={(content) => void handleRestoreSnapshotContent(content)}
          />
        </Suspense>
      )}
      </div>
    </>
  );
};
