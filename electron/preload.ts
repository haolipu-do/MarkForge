/**
 * @file electron/preload.ts
 * @description Electron 预加载脚本，通过 contextBridge 安全向渲染进程暴露 window.electronAPI 原生能力接口
 * @module Electron 主进程核心
 */
import { contextBridge, ipcRenderer } from 'electron';

export interface FileItem {
  name: string;
  path: string;
  isDirectory: boolean;
  mtimeMs?: number;
  children?: FileItem[];
}

export interface WorkspaceSearchMatch {
  filePath: string;
  fileName: string;
  relPath: string;
  line: number;
  text: string;
}

export interface WorkspaceSearchResult {
  matches: WorkspaceSearchMatch[];
  truncated: boolean;
  scannedFiles: number;
}

export interface SavedAssetResult {
  markdownPath: string;
  absPath: string;
  fileName: string;
}

export interface ScannedWikiNode {
  path: string;
  name: string;
  relPath: string;
  title: string;
}

export interface ScannedWikiEdge {
  sourcePath: string;
  sourceName: string;
  sourceRelPath: string;
  targetName: string;
  resolvedPath: string | null;
  line: number;
  snippet: string;
}

export interface InitialFileData {
  path: string;
  name: string;
  content?: string;
  encoding?: 'utf-8' | 'gbk';
  isImage?: boolean;
}

export interface GitStatusResult {
  isRepo: boolean;
  gitAvailable: boolean;
  branch: string;
  hasRemote: boolean;
  files: { code: string; path: string }[];
  error?: string;
}

export interface UpdateAssetInfo {
  name: string;
  downloadUrl: string;
  size: number;
  sha256?: string;
  isCustomInstaller: boolean;
}

export interface UpdateCheckResult {
  ok: boolean;
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  releaseUrl: string;
  asset?: UpdateAssetInfo | null;
  checkedAt: string;
  error?: string;
  errorCode?: 'no-release' | 'rate-limit' | 'network' | 'timeout' | 'http' | 'no-asset' | 'unknown';
}

export interface UpdateDownloadProgress {
  received: number;
  total: number;
  percent: number;
  speedBps: number;
}

export interface UpdateDownloadResult {
  ok: boolean;
  cancelled?: boolean;
  filePath?: string;
  isCustomInstaller?: boolean;
  error?: string;
}

export interface ElectronAPI {
  // 窗口控制
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  forceClose: () => Promise<void>;
  onTryClose: (callback: () => void) => () => void;
  isMaximized: () => Promise<boolean>;
  setAlwaysOnTop: (flag?: boolean) => Promise<boolean>;
  isAlwaysOnTop: () => Promise<boolean>;
  toggleDevTools: () => Promise<boolean>;
  isDevToolsOpened: () => Promise<boolean>;
  onDevToolsChanged: (callback: (isOpen: boolean) => void) => () => void;
  setGlassMode: (payload: { enabled: boolean; theme?: 'light' | 'dark' }) => Promise<{
    supported: boolean;
    active: boolean;
    material: 'acrylic' | 'none';
    needsRestart?: boolean;
  }>;
  relaunchApp: () => Promise<void>;

  // 对话框与文件操作
  openFile: () => Promise<{ path: string; name: string; content: string; encoding?: 'utf-8' | 'gbk'; isBinary?: boolean } | null>;
  openFolder: () => Promise<{ folderPath: string; tree: FileItem[] } | null>;
  readFile: (filePath: string) => Promise<string>;
  readFileWithEncoding: (
    filePath: string,
    preferredEncoding?: 'utf-8' | 'gbk'
  ) => Promise<{ content: string; encoding: 'utf-8' | 'gbk' }>;
  readFileBinary: (filePath: string) => Promise<{ data: Uint8Array; size: number }>;
  writeFile: (filePath: string, content: string) => Promise<boolean>;
  saveFileAs: (defaultName: string, content: string) => Promise<{ path: string; name: string } | null>;
  createFile: (dirPath: string, fileName: string) => Promise<{ path: string; name: string } | null>;
  createDirectory: (dirPath: string, folderName: string) => Promise<string | null>;
  deleteItem: (itemPath: string) => Promise<boolean>;
  renameItem: (oldPath: string, newName: string) => Promise<string | null>;
  moveItem: (srcPath: string, destDir: string) => Promise<{ ok: boolean; newPath?: string; error?: string }>;
  readDir: (dirPath: string) => Promise<FileItem[]>;
  listTemplates: (dirPath: string) => Promise<Array<{ name: string; fileName: string; content: string; path: string }>>;
  ensureDailyNote: (baseDir: string, relDir: string, fileName: string, initialContent: string) => Promise<{ path: string; name: string; created: boolean }>;
  saveSnapshot: (filePath: string, content: string) => Promise<{ skipped: boolean; id?: string; count: number } | null>;
  listSnapshots: (filePath: string) => Promise<Array<{ id: string; createdAt: number; chars: number; hash: string }>>;
  readSnapshot: (filePath: string, snapshotId: string) => Promise<string | null>;
  scanWorkspaceTags: (dirPath: string) => Promise<Array<{ tag: string; count: number; files: Array<{ path: string; name: string; relPath: string }> }>>;
  openQuickCapture: () => Promise<void>;
  setWorkspaceContext: (payload: { docPath?: string | null; workspacePath?: string | null }) => Promise<void>;
  saveAsset: (payload: {
    docPath?: string | null;
    workspacePath?: string | null;
    fileName: string;
    base64Data: string;
  }) => Promise<SavedAssetResult>;
  pickImage: (payload: { docPath?: string | null; workspacePath?: string | null }) => Promise<SavedAssetResult | null>;
  searchWorkspace: (
    dirPath: string,
    query: string,
    options?: {
      caseSensitive?: boolean;
      useRegex?: boolean;
      wholeWord?: boolean;
      extFilter?: 'all' | 'md' | 'txt';
      maxResults?: number;
    }
  ) => Promise<WorkspaceSearchResult & { error?: string }>;
  replaceInWorkspace: (
    dirPath: string,
    query: string,
    replacement: string,
    options?: {
      caseSensitive?: boolean;
      useRegex?: boolean;
      wholeWord?: boolean;
      extFilter?: 'all' | 'md' | 'txt';
    }
  ) => Promise<{ ok: boolean; filesChanged: number; totalReplaced: number; changedPaths?: string[]; error?: string }>;

  // 导出功能
  exportPDF: (title: string, options?: { htmlContent?: string; theme?: 'light' | 'dark'; baseHref?: string }) => Promise<string | null>;
  exportHTML: (title: string, htmlContent: string, options?: { theme?: 'light' | 'dark'; baseHref?: string }) => Promise<string | null>;
  exportImage: (title: string, options?: { htmlContent?: string; theme?: 'light' | 'dark'; baseHref?: string; width?: number }) => Promise<string | null>;
  exportText: (title: string, content: string, ext?: string) => Promise<string | null>;
  exportCards: (title: string, cardsHtml: string[], options?: { theme?: 'light' | 'dark'; baseHref?: string; width?: number }) => Promise<string[] | null>;
  copyRichText: (html: string, text: string) => Promise<boolean>;

  // 双链与同步中心
  scanWorkspaceLinks: (dirPath: string) => Promise<{ nodes: ScannedWikiNode[]; edges: ScannedWikiEdge[] }>;
  gitStatus: (dirPath: string) => Promise<GitStatusResult>;
  gitInit: (dirPath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitDiff: (dirPath: string, filePath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitCommit: (dirPath: string, message: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitPull: (dirPath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitPush: (dirPath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  webdavTest: (cfg: { url: string; username: string; password: string; remoteDir: string }) => Promise<{ ok: boolean; message: string }>;
  webdavPushWorkspace: (dirPath: string, cfg: { url: string; username: string; password: string; remoteDir: string }) => Promise<{ ok: boolean; uploaded: number; message: string }>;
  webdavPullWorkspace: (dirPath: string, cfg: { url: string; username: string; password: string; remoteDir: string }) => Promise<{ ok: boolean; downloaded: number; message: string }>;

  // 系统调用
  showItemInFolder: (filePath: string) => void;
  openExternal: (url: string) => Promise<boolean>;
  getInitialFile: () => Promise<string | null>;
  getInitialFileData: () => Promise<InitialFileData | null>;
  getPortableInfo: () => Promise<{ isPortable: boolean; dataDir: string }>;
  syncWatchedFiles: (filePaths: string[]) => Promise<number>;
  onExternalFileChanged: (callback: (payload: { path: string; event: 'change' | 'removed' }) => void) => () => void;
  onFileOpenedFromSystem: (callback: (filePath: string) => void) => () => void;

  // 软件更新（GitHub Releases）
  checkForUpdates: () => Promise<UpdateCheckResult>;
  downloadUpdate: (payload: {
    url: string;
    fileName: string;
    size?: number;
    sha256?: string;
    isCustomInstaller?: boolean;
  }) => Promise<UpdateDownloadResult>;
  cancelUpdateDownload: () => Promise<boolean>;
  installUpdate: (filePath?: string) => Promise<{ ok: boolean; error?: string }>;
  openReleasePage: (url?: string) => Promise<boolean>;
  onUpdateDownloadProgress: (callback: (progress: UpdateDownloadProgress) => void) => () => void;

  // 安装向导
  installer?: {
    isInstallerMode: () => Promise<boolean>;
    getDefaultPath: () => Promise<string>;
    checkInstalled: (targetPath?: string) => Promise<{ isInstalled: boolean; path: string }>;
    selectDirectory: () => Promise<string | null>;
    startInstall: (options: { targetDir: string; createDesktopShortcut: boolean }) => Promise<{ success: boolean; error?: string }>;
    onProgress: (callback: (data: { percent: number; message: string }) => void) => () => void;
    launchApp: (targetDir?: string) => Promise<void>;
    minimize: () => void;
    close: () => void;
  };
}

contextBridge.exposeInMainWorld('electronAPI', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  forceClose: () => ipcRenderer.invoke('window:force-close'),
  onTryClose: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('window:try-close', listener);
    return () => {
      ipcRenderer.removeListener('window:try-close', listener);
    };
  },
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  setAlwaysOnTop: (flag?: boolean) => ipcRenderer.invoke('window:setAlwaysOnTop', flag),
  isAlwaysOnTop: () => ipcRenderer.invoke('window:isAlwaysOnTop'),
  toggleDevTools: () => ipcRenderer.invoke('window:toggleDevTools'),
  isDevToolsOpened: () => ipcRenderer.invoke('window:isDevToolsOpened'),
  onDevToolsChanged: (callback: (isOpen: boolean) => void) => {
    const listener = (_event: any, isOpen: boolean) => callback(isOpen);
    ipcRenderer.on('window:devtools-changed', listener);
    return () => {
      ipcRenderer.removeListener('window:devtools-changed', listener);
    };
  },
  setGlassMode: (payload: { enabled: boolean; theme?: 'light' | 'dark' }) =>
    ipcRenderer.invoke('window:setGlassMode', payload),
  relaunchApp: () => ipcRenderer.invoke('window:relaunch'),

  openFile: () => ipcRenderer.invoke('file:open'),
  openFolder: () => ipcRenderer.invoke('folder:open'),
  readFile: (filePath: string) => ipcRenderer.invoke('file:read', filePath),
  readFileWithEncoding: (filePath: string, preferredEncoding?: 'utf-8' | 'gbk') =>
    ipcRenderer.invoke('file:readWithEncoding', filePath, preferredEncoding),
  readFileBinary: (filePath: string) => ipcRenderer.invoke('file:readBinary', filePath),
  writeFile: (filePath: string, content: string) => ipcRenderer.invoke('file:write', filePath, content),
  saveFileAs: (defaultName: string, content: string) => ipcRenderer.invoke('file:saveAs', defaultName, content),
  createFile: (dirPath: string, fileName: string) => ipcRenderer.invoke('file:create', dirPath, fileName),
  createDirectory: (dirPath: string, folderName: string) => ipcRenderer.invoke('folder:create', dirPath, folderName),
  deleteItem: (itemPath: string) => ipcRenderer.invoke('item:delete', itemPath),
  renameItem: (oldPath: string, newName: string) => ipcRenderer.invoke('item:rename', oldPath, newName),
  moveItem: (srcPath: string, destDir: string) => ipcRenderer.invoke('item:move', srcPath, destDir),
  readDir: (dirPath: string) => ipcRenderer.invoke('folder:read', dirPath),
  listTemplates: (dirPath: string) => ipcRenderer.invoke('workspace:listTemplates', dirPath),
  ensureDailyNote: (baseDir: string, relDir: string, fileName: string, initialContent: string) =>
    ipcRenderer.invoke('workspace:ensureDailyNote', baseDir, relDir, fileName, initialContent),
  saveSnapshot: (filePath: string, content: string) => ipcRenderer.invoke('snapshot:save', filePath, content),
  listSnapshots: (filePath: string) => ipcRenderer.invoke('snapshot:list', filePath),
  readSnapshot: (filePath: string, snapshotId: string) => ipcRenderer.invoke('snapshot:read', filePath, snapshotId),
  scanWorkspaceTags: (dirPath: string) => ipcRenderer.invoke('workspace:scanTags', dirPath),
  openQuickCapture: () => ipcRenderer.invoke('capture:open'),
  setWorkspaceContext: (payload: { docPath?: string | null; workspacePath?: string | null }) =>
    ipcRenderer.invoke('workspace:setContext', payload),
  saveAsset: (payload: {
    docPath?: string | null;
    workspacePath?: string | null;
    fileName: string;
    base64Data: string;
  }) => ipcRenderer.invoke('asset:save', payload),
  pickImage: (payload: { docPath?: string | null; workspacePath?: string | null }) =>
    ipcRenderer.invoke('asset:pickImage', payload),
  searchWorkspace: (
    dirPath: string,
    query: string,
    options?: {
      caseSensitive?: boolean;
      useRegex?: boolean;
      wholeWord?: boolean;
      extFilter?: 'all' | 'md' | 'txt';
      maxResults?: number;
    }
  ) => ipcRenderer.invoke('workspace:search', dirPath, query, options),
  replaceInWorkspace: (
    dirPath: string,
    query: string,
    replacement: string,
    options?: {
      caseSensitive?: boolean;
      useRegex?: boolean;
      wholeWord?: boolean;
      extFilter?: 'all' | 'md' | 'txt';
    }
  ) => ipcRenderer.invoke('workspace:replace', dirPath, query, replacement, options),

  exportPDF: (title: string, options?: { htmlContent?: string; theme?: 'light' | 'dark'; baseHref?: string }) =>
    ipcRenderer.invoke('export:pdf', title, options),
  exportHTML: (title: string, htmlContent: string, options?: { theme?: 'light' | 'dark'; baseHref?: string }) =>
    ipcRenderer.invoke('export:html', title, htmlContent, options),
  exportImage: (title: string, options?: { htmlContent?: string; theme?: 'light' | 'dark'; baseHref?: string; width?: number }) =>
    ipcRenderer.invoke('export:image', title, options),
  exportText: (title: string, content: string, ext?: string) => ipcRenderer.invoke('export:text', title, content, ext),
  exportCards: (title: string, cardsHtml: string[], options?: { theme?: 'light' | 'dark'; baseHref?: string; width?: number }) =>
    ipcRenderer.invoke('export:cards', title, cardsHtml, options),
  copyRichText: (html: string, text: string) => ipcRenderer.invoke('system:copyRichText', html, text),

  scanWorkspaceLinks: (dirPath: string) => ipcRenderer.invoke('workspace:scanLinks', dirPath),
  gitStatus: (dirPath: string) => ipcRenderer.invoke('git:status', dirPath),
  gitInit: (dirPath: string) => ipcRenderer.invoke('git:init', dirPath),
  gitDiff: (dirPath: string, filePath: string) => ipcRenderer.invoke('git:diff', dirPath, filePath),
  gitCommit: (dirPath: string, message: string) => ipcRenderer.invoke('git:commit', dirPath, message),
  gitPull: (dirPath: string) => ipcRenderer.invoke('git:pull', dirPath),
  gitPush: (dirPath: string) => ipcRenderer.invoke('git:push', dirPath),
  webdavTest: (cfg: any) => ipcRenderer.invoke('webdav:test', cfg),
  webdavPushWorkspace: (dirPath: string, cfg: any) => ipcRenderer.invoke('webdav:pushWorkspace', dirPath, cfg),
  webdavPullWorkspace: (dirPath: string, cfg: any) => ipcRenderer.invoke('webdav:pullWorkspace', dirPath, cfg),

  showItemInFolder: (filePath: string) => ipcRenderer.invoke('system:showItem', filePath),
  openExternal: (url: string) => ipcRenderer.invoke('system:openExternal', url),
  getInitialFile: () => ipcRenderer.invoke('app:getInitialFile'),
  getInitialFileData: () => ipcRenderer.invoke('app:getInitialFileData'),
  getPortableInfo: () => ipcRenderer.invoke('app:getPortableInfo'),
  syncWatchedFiles: (filePaths: string[]) => ipcRenderer.invoke('file:syncWatched', filePaths),
  onExternalFileChanged: (callback: (payload: { path: string; event: 'change' | 'removed' }) => void) => {
    const listener = (_event: any, payload: { path: string; event: 'change' | 'removed' }) => callback(payload);
    ipcRenderer.on('file:externalChanged', listener);
    return () => {
      ipcRenderer.removeListener('file:externalChanged', listener);
    };
  },
  onFileOpenedFromSystem: (callback: (filePath: string) => void) => {
    const listener = (_event: any, filePath: string) => callback(filePath);
    ipcRenderer.on('file:opened-from-system', listener);
    return () => {
      ipcRenderer.removeListener('file:opened-from-system', listener);
    };
  },

  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: (payload: {
    url: string;
    fileName: string;
    size?: number;
    sha256?: string;
    isCustomInstaller?: boolean;
  }) => ipcRenderer.invoke('update:download', payload),
  cancelUpdateDownload: () => ipcRenderer.invoke('update:cancelDownload'),
  installUpdate: (filePath?: string) => ipcRenderer.invoke('update:install', filePath),
  openReleasePage: (url?: string) => ipcRenderer.invoke('update:openReleasePage', url),
  onUpdateDownloadProgress: (callback: (progress: UpdateDownloadProgress) => void) => {
    const listener = (_event: any, progress: UpdateDownloadProgress) => callback(progress);
    ipcRenderer.on('update:download-progress', listener);
    return () => {
      ipcRenderer.removeListener('update:download-progress', listener);
    };
  },

  installer: {
    isInstallerMode: () => ipcRenderer.invoke('installer:isInstallerMode'),
    getDefaultPath: () => ipcRenderer.invoke('installer:getDefaultPath'),
    checkInstalled: (targetPath?: string) => ipcRenderer.invoke('installer:checkInstalled', targetPath),
    selectDirectory: () => ipcRenderer.invoke('installer:selectDirectory'),
    startInstall: (options: { targetDir: string; createDesktopShortcut: boolean }) =>
      ipcRenderer.invoke('installer:startInstall', options),
    onProgress: (callback: (data: { percent: number; message: string }) => void) => {
      const listener = (_event: any, data: { percent: number; message: string }) => callback(data);
      ipcRenderer.on('installer:progress', listener);
      return () => {
        ipcRenderer.removeListener('installer:progress', listener);
      };
    },
    launchApp: (targetDir?: string) => ipcRenderer.invoke('installer:launchApp', targetDir),
    minimize: () => ipcRenderer.invoke('installer:minimize'),
    close: () => ipcRenderer.invoke('installer:close'),
  },
});
