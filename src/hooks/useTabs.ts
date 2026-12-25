/**
 * @file src/hooks/useTabs.ts
 * @description 管理多文档标签页增删切换、本地文件 1.5s 防抖自动保存、系统外部文件打开监听及未保存关闭确认流
 * @module 标签页与文件状态 Hook
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { TabItem } from '../components/Tabs';
import { DEFAULT_WELCOME_DOC } from '../constants/welcomeDoc';
import { isDocxFile, isJsonFile, isPlainTextFile, isTextViewerFile } from '../utils/fileTypes';
import { parseAndFormatJson } from '../utils/jsonHighlight';
import type { InitialFileData } from '../types/electron';

export function createWelcomeTab(): TabItem {
  return {
    id: 'tab-welcome',
    name: '欢迎使用.md',
    content: DEFAULT_WELCOME_DOC,
    isDirty: false,
  };
}

/**
 * 读取指定标签页的最新正文（纯文本标签直接读取受控状态，避免误读已卸载的 Markdown 编辑器缓存）
 */
function getLatestTabContent(tab: TabItem): string {
  if (isDocxFile(tab.path || tab.name)) {
    return '';
  }
  if (isTextViewerFile(tab.path || tab.name)) {
    return tab.content;
  }
  return (window as any).__vditor?.getValue?.() ?? tab.content;
}

interface UseTabsOptions {
  deferInitialTab?: boolean;
  onRefreshFolder?: () => void;
  lineEnding?: 'CRLF' | 'LF';
  onLineEndingDetected?: (le: 'CRLF' | 'LF') => void;
  onPreviewImage?: (imagePath: string) => void;
  onFileOpened?: (filePath: string) => void;
}

/**
 * 自动探测文档文本当前使用的行尾换行符类型（CRLF 或 LF）
 */
export function detectLineEnding(content: string): 'CRLF' | 'LF' {
  const firstLf = content.indexOf('\n');
  if (firstLf >= 0) {
    return firstLf > 0 && content.charCodeAt(firstLf - 1) === 13 ? 'CRLF' : 'LF';
  }
  return 'CRLF';
}

/**
 * 将文档正文统一转换为指定的行尾换行符格式（CRLF 或 LF）
 */
export function applyLineEnding(content: string, lineEnding: 'CRLF' | 'LF'): string {
  const normalized = content.replace(/\r\n/g, '\n');
  return lineEnding === 'CRLF' ? normalized.replace(/\n/g, '\r\n') : normalized;
}

/**
 * 管理编辑器已打开标签页、本地静默自动保存、系统「打开方式」文件传入事件
 * 以及未保存文档关闭前的确认弹窗流程。
 */
export function useTabs({ deferInitialTab = false, onRefreshFolder, lineEnding = 'CRLF', onLineEndingDetected, onPreviewImage, onFileOpened }: UseTabsOptions = {}) {
  const [tabs, setTabs] = useState<TabItem[]>(() => (deferInitialTab ? [] : [createWelcomeTab()]));
  const [activeTabId, setActiveTabId] = useState<string>(() => (deferInitialTab ? '' : 'tab-welcome'));
  const [pendingClose, setPendingClose] = useState<{ type: 'tab' | 'app'; tabId: string } | null>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});

  const onRefreshFolderRef = useRef(onRefreshFolder);
  onRefreshFolderRef.current = onRefreshFolder;
  const onFileOpenedRef = useRef(onFileOpened);
  onFileOpenedRef.current = onFileOpened;

  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];
  const pendingTab = pendingClose ? tabs.find(t => t.id === pendingClose.tabId) : null;
  const activeTabScrollTop = scrollPositionsRef.current[activeTabId] || 0;

  // 已打开本地文件的防抖自动保存（只读 Word 文档跳过写回）
  useEffect(() => {
    if (!activeTab || !activeTab.path || !activeTab.isDirty || isDocxFile(activeTab.path || activeTab.name)) return;
    const timer = setTimeout(async () => {
      try {
        const latestContent = getLatestTabContent(activeTab);
        const formatted = applyLineEnding(latestContent, lineEnding);
        await window.electronAPI?.writeFile(activeTab.path!, formatted);
        setTabs(prev =>
          prev.map(t =>
            t.id === activeTab.id ? { ...t, content: latestContent, isDirty: false, encoding: 'utf-8' } : t
          )
        );
      } catch (err) {
        console.error('Auto save failed:', err);
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [activeTab?.content, activeTab?.isDirty, activeTab?.path, lineEnding]);

  // 使用 ref 记录每个标签页的滚动位置，避免滚动时触发整棵 React 组件树重渲染
  const handleTabScrollChange = useCallback((tabId: string, scrollTop: number) => {
    scrollPositionsRef.current[tabId] = scrollTop;
  }, []);

  const handleTabContentChange = useCallback((tabId: string, newContent: string) => {
    setTabs(prev =>
      prev.map(tab =>
        tab.id === tabId ? { ...tab, content: newContent, isDirty: true } : tab
      )
    );
  }, []);

  const handleScrollChange = useCallback((scrollTop: number) => {
    scrollPositionsRef.current[activeTabId] = scrollTop;
  }, [activeTabId]);

  const handleContentChange = useCallback((newContent: string) => {
    setTabs(prev =>
      prev.map(tab =>
        tab.id === activeTabId ? { ...tab, content: newContent, isDirty: true } : tab
      )
    );
  }, [activeTabId]);

  const handleSelectTab = useCallback((id: string) => {
    setActiveTabId(id);
  }, []);

  const doCloseTab = useCallback((id: string) => {
    setTabs(prev => {
      const filtered = prev.filter(t => t.id !== id);
      if (filtered.length === 0) {
        setActiveTabId('');
        return [];
      }

      if (activeTabId === id) {
        const currentIndex = prev.findIndex(t => t.id === id);
        const nextTab = filtered[Math.min(currentIndex, filtered.length - 1)];
        setActiveTabId(nextTab.id);
      }
      return filtered;
    });
  }, [activeTabId]);

  const handleCloseTab = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const targetTab = tabs.find(t => t.id === id);
    if (!targetTab) return;

    if (targetTab.isDirty) {
      setActiveTabId(id);
      setPendingClose({ type: 'tab', tabId: id });
      return;
    }

    doCloseTab(id);
  }, [tabs, doCloseTab]);

  const handleNewTab = useCallback((customFileName?: string) => {
    setTabs(prev => {
      const trimmed = typeof customFileName === 'string' ? customFileName.trim() : '';
      const targetName = trimmed || `未命名-${prev.length + 1}.md`;
      const isTxt = isPlainTextFile(targetName);
      const isJson = isJsonFile(targetName);
      const title = targetName.replace(/\.(md|markdown|txt|log|json)$/i, '') || '新文档';
      const newTab: TabItem = {
        id: `tab-${Date.now()}`,
        name: targetName,
        content: isJson ? '{\n  \n}\n' : isTxt ? '' : `# ${title}\n\n在此输入正文内容...\n`,
        isDirty: false,
        encoding: 'utf-8',
      };
      setActiveTabId(newTab.id);
      return [...prev, newTab];
    });
  }, []);

  const handleOpenFile = useCallback(async () => {
    const res = await window.electronAPI?.openFile();
    if (!res) return;
    const isBinaryDocx = Boolean(res.isBinary || isDocxFile(res.path || res.name));
    if (!isBinaryDocx) {
      onLineEndingDetected?.(detectLineEnding(res.content));
    }
    onFileOpenedRef.current?.(res.path);

    setTabs(prev => {
      const existing = prev.find(t => t.path === res.path);
      if (existing) {
        setActiveTabId(existing.id);
        return prev;
      }
      const newTab: TabItem = {
        id: `tab-${Date.now()}`,
        name: res.name,
        path: res.path,
        content: isBinaryDocx ? '' : res.content,
        isDirty: false,
        encoding: res.encoding || 'utf-8',
      };
      setActiveTabId(newTab.id);
      return [...prev, newTab];
    });
  }, []);

  const handleSaveFileAs = useCallback(async () => {
    if (!activeTab || isDocxFile(activeTab.path || activeTab.name)) return;
    const latestContent = getLatestTabContent(activeTab);
    const formatted = applyLineEnding(latestContent, lineEnding);
    const res = await window.electronAPI?.saveFileAs(activeTab.name, formatted);
    if (res) {
      setTabs(prev =>
        prev.map(t =>
          t.id === activeTab.id
            ? { ...t, path: res.path, name: res.name, content: latestContent, isDirty: false, encoding: 'utf-8' }
            : t
        )
      );
      onRefreshFolderRef.current?.();
      onFileOpenedRef.current?.(res.path);
    }
  }, [activeTab, lineEnding]);

  const handleSaveFile = useCallback(async () => {
    if (!activeTab || isDocxFile(activeTab.path || activeTab.name)) return;
    const latestContent = getLatestTabContent(activeTab);

    if (activeTab.path) {
      const formatted = applyLineEnding(latestContent, lineEnding);
      await window.electronAPI?.writeFile(activeTab.path, formatted);
      setTabs(prev =>
        prev.map(t =>
          t.id === activeTab.id ? { ...t, content: latestContent, isDirty: false, encoding: 'utf-8' } : t
        )
      );
    } else {
      await handleSaveFileAs();
    }
  }, [activeTab, handleSaveFileAs, lineEnding]);

  const openPreloadedFile = useCallback(
    (data: InitialFileData, options?: { replaceWelcome?: boolean }) => {
      const cleanPath = data.path?.trim();
      if (!cleanPath) return;

      if (data.isImage || /\.(png|jpe?g|gif|svg|webp|bmp|ico)$/i.test(cleanPath)) {
        onPreviewImage?.(cleanPath);
        return;
      }

      const isBinaryDocx = Boolean(data.isBinary || isDocxFile(cleanPath));
      const content = isBinaryDocx ? '' : data.content ?? '';
      const encoding = data.encoding || 'utf-8';
      if (!isBinaryDocx) {
        onLineEndingDetected?.(detectLineEnding(content));
      }
      onFileOpenedRef.current?.(cleanPath);

      const fileName = data.name || cleanPath.split(/[/\\]/).pop() || '未命名.md';
      const newTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newTab: TabItem = {
        id: newTabId,
        name: fileName,
        path: cleanPath,
        content,
        isDirty: false,
        encoding,
      };

      setTabs(prev => {
        const existing = prev.find(t => t.path && t.path.toLowerCase() === cleanPath.toLowerCase());
        if (existing) {
          setActiveTabId(existing.id);
          return prev;
        }
        const onlyWelcomeTab = prev.length === 1 && prev[0].id === 'tab-welcome' && !prev[0].path;
        if (prev.length === 0 || (onlyWelcomeTab && (!prev[0].isDirty || options?.replaceWelcome))) {
          setActiveTabId(newTabId);
          return [newTab];
        }
        setActiveTabId(newTabId);
        return [...prev, newTab];
      });
    },
    [onLineEndingDetected, onPreviewImage]
  );

  const restoreWelcomeTab = useCallback(() => {
    const welcome = createWelcomeTab();
    setTabs(prev => (prev.length === 0 ? [welcome] : prev));
    setActiveTabId(prev => prev || welcome.id);
  }, []);

  const openFileByPath = useCallback(async (filePath: string, options?: { replaceWelcome?: boolean }) => {
    try {
      const cleanPath = filePath.trim();
      if (!cleanPath) return;

      if (/\.(png|jpe?g|gif|svg|webp|bmp|ico)$/i.test(cleanPath)) {
        onPreviewImage?.(cleanPath);
        return;
      }

      const isBinaryDocx = isDocxFile(cleanPath);
      let content: string | undefined;
      let encoding: 'utf-8' | 'gbk' = 'utf-8';
      if (isBinaryDocx) {
        content = '';
      } else if (isTextViewerFile(cleanPath) && window.electronAPI?.readFileWithEncoding) {
        const decoded = await window.electronAPI.readFileWithEncoding(cleanPath);
        content = decoded?.content;
        encoding = decoded?.encoding || 'utf-8';
      } else {
        content = await window.electronAPI?.readFile(cleanPath);
      }
      if (content === undefined) return;
      if (!isBinaryDocx) {
        onLineEndingDetected?.(detectLineEnding(content));
      }
      onFileOpenedRef.current?.(cleanPath);

      const fileName = cleanPath.split(/[/\\]/).pop() || '未命名.md';
      const newTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newTab: TabItem = {
        id: newTabId,
        name: fileName,
        path: cleanPath,
        content,
        isDirty: false,
        encoding,
      };

      setTabs(prev => {
        const existing = prev.find(t => t.path && t.path.toLowerCase() === cleanPath.toLowerCase());
        if (existing) {
          setActiveTabId(existing.id);
          return prev;
        }
        const onlyWelcomeTab = prev.length === 1 && prev[0].id === 'tab-welcome' && !prev[0].path;
        if (prev.length === 0 || (onlyWelcomeTab && (!prev[0].isDirty || options?.replaceWelcome))) {
          setActiveTabId(newTabId);
          return [newTab];
        }
        setActiveTabId(newTabId);
        return [...prev, newTab];
      });
    } catch (err) {
      console.error('Failed to open file from system:', err);
    }
  }, []);

  // 监听操作系统外部「打开方式」运行期传入的文件路径（冷启动文件由 App 启动流程统一接管）
  useEffect(() => {
    const cleanup = window.electronAPI?.onFileOpenedFromSystem?.(filePath => {
      if (filePath) openFileByPath(filePath);
    });

    return () => {
      cleanup?.();
    };
  }, [openFileByPath]);

  const handleTryCloseApp = useCallback(() => {
    const dirtyTab = tabs.find(t => t.isDirty);
    if (dirtyTab) {
      setActiveTabId(dirtyTab.id);
      setPendingClose({ type: 'app', tabId: dirtyTab.id });
    } else if (window.electronAPI?.forceClose) {
      window.electronAPI.forceClose();
    } else {
      window.close();
    }
  }, [tabs]);

  useEffect(() => {
    if (window.electronAPI?.onTryClose) {
      return window.electronAPI.onTryClose(() => {
        handleTryCloseApp();
      });
    }
  }, [handleTryCloseApp]);

  const advanceAppClose = useCallback((resolvedTabId: string) => {
    const remainingDirtyTabs = tabs.filter(t => t.id !== resolvedTabId && t.isDirty);
    if (remainingDirtyTabs.length > 0) {
      setActiveTabId(remainingDirtyTabs[0].id);
      setPendingClose({ type: 'app', tabId: remainingDirtyTabs[0].id });
    } else {
      setPendingClose(null);
      if (window.electronAPI?.forceClose) {
        window.electronAPI.forceClose();
      } else {
        window.close();
      }
    }
  }, [tabs]);

  const handleModalCancel = useCallback(() => {
    setPendingClose(null);
  }, []);

  const handleModalDiscard = useCallback(() => {
    if (!pendingClose) return;
    const currentTabId = pendingClose.tabId;

    if (pendingClose.type === 'tab') {
      setPendingClose(null);
      doCloseTab(currentTabId);
    } else {
      setTabs(prev => prev.map(t => (t.id === currentTabId ? { ...t, isDirty: false } : t)));
      advanceAppClose(currentTabId);
    }
  }, [pendingClose, doCloseTab, advanceAppClose]);

  const handleModalSave = useCallback(async () => {
    if (!pendingClose) return;
    const currentTabId = pendingClose.tabId;
    const targetTab = tabs.find(t => t.id === currentTabId);
    if (!targetTab) {
      setPendingClose(null);
      return;
    }

    let saveSuccess = false;
    let savedPath = targetTab.path;
    let savedName = targetTab.name;
    const formatted = applyLineEnding(targetTab.content, lineEnding);

    if (targetTab.path) {
      const ok = await window.electronAPI?.writeFile(targetTab.path, formatted);
      if (ok !== false) saveSuccess = true;
    } else {
      const res = await window.electronAPI?.saveFileAs(targetTab.name, formatted);
      if (res) {
        saveSuccess = true;
        savedPath = res.path;
        savedName = res.name;
        onRefreshFolderRef.current?.();
        onFileOpenedRef.current?.(res.path);
      }
    }

    if (!saveSuccess) return;

    setTabs(prev =>
      prev.map(t => (t.id === currentTabId ? { ...t, path: savedPath, name: savedName, isDirty: false } : t))
    );

    if (pendingClose.type === 'tab') {
      setPendingClose(null);
      doCloseTab(currentTabId);
    } else {
      advanceAppClose(currentTabId);
    }
  }, [pendingClose, tabs, doCloseTab, advanceAppClose, lineEnding]);

  /**
   * 按指定文本编码（UTF-8 / GBK）重新加载磁盘纯文本文件
   */
  const handleReloadTabEncoding = useCallback(
    async (tabId: string, preferredEncoding: 'utf-8' | 'gbk') => {
      const targetTab = tabs.find(t => t.id === tabId);
      if (!targetTab?.path || !window.electronAPI?.readFileWithEncoding) return;
      try {
        const res = await window.electronAPI.readFileWithEncoding(targetTab.path, preferredEncoding);
        if (!res) return;
        onLineEndingDetected?.(detectLineEnding(res.content));
        setTabs(prev =>
          prev.map(t =>
            t.id === tabId ? { ...t, content: res.content, isDirty: false, encoding: res.encoding } : t
          )
        );
      } catch (err) {
        console.error('Reload encoding failed:', err);
      }
    },
    [tabs, onLineEndingDetected]
  );

  /**
   * 将纯文本内容复制为一个未保存的 Markdown 新标签页，便于后续格式化排版而不改动原 TXT
   */
  const handleConvertTxtToMarkdown = useCallback(
    (tabId: string) => {
      const source = tabs.find(t => t.id === tabId);
      if (!source) return;
      const isJson = isJsonFile(source.path || source.name);
      const baseName = source.name.replace(/\.(txt|log|json)$/i, '') || '未命名文档';
      let mdContent = source.content;
      if (isJson) {
        const formatted = parseAndFormatJson(source.content).formatted;
        mdContent = `# ${baseName}\n\n\`\`\`json\n${formatted}\n\`\`\`\n`;
      }
      const mdTab: TabItem = {
        id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${baseName}.md`,
        content: mdContent,
        isDirty: true,
        encoding: 'utf-8',
      };
      setTabs(prev => [...prev, mdTab]);
      setActiveTabId(mdTab.id);
    },
    [tabs]
  );

  /**
   * 创建一份来自只读文档（如 Word .docx）提取内容的未保存 Markdown 新标签页
   */
  const handleCreateMarkdownCopy = useCallback((markdown: string, suggestedTitle: string) => {
    const cleanTitle = (suggestedTitle || '未命名文档').replace(/\.docx?$/i, '') || '未命名文档';
    const mdTab: TabItem = {
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${cleanTitle}.md`,
      content: markdown,
      isDirty: true,
      encoding: 'utf-8',
    };
    setTabs(prev => [...prev, mdTab]);
    setActiveTabId(mdTab.id);
  }, []);

  return {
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
    handleNewTab,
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
  };
}
