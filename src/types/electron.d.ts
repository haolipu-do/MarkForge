/**
 * @file src/types/electron.d.ts
 * @description 渲染进程共享的 ElectronAPI、文件树节点 FileItem 及 Window 全局对象类型声明
 * @module 类型定义模块
 */
import type { ExportThemePalette } from '../themes/types';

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
  isBinary?: boolean;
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
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  forceClose?: () => Promise<void>;
  onTryClose?: (callback: () => void) => () => void;
  isMaximized: () => Promise<boolean>;
  setAlwaysOnTop: (flag?: boolean) => Promise<boolean>;
  isAlwaysOnTop: () => Promise<boolean>;
  toggleDevTools?: () => Promise<boolean>;
  isDevToolsOpened?: () => Promise<boolean>;
  onDevToolsChanged?: (callback: (isOpen: boolean) => void) => () => void;
  setGlassMode?: (payload: { enabled: boolean; theme?: 'light' | 'dark' }) => Promise<{
    supported: boolean;
    active: boolean;
    material: 'acrylic' | 'none';
    needsRestart?: boolean;
  }>;
  relaunchApp?: () => Promise<void>;

  openFile: () => Promise<{ path: string; name: string; content: string; encoding?: 'utf-8' | 'gbk'; isBinary?: boolean } | null>;
  openFolder: () => Promise<{ folderPath: string; tree: FileItem[] } | null>;
  readFile: (filePath: string) => Promise<string>;
  readFileWithEncoding?: (
    filePath: string,
    preferredEncoding?: 'utf-8' | 'gbk'
  ) => Promise<{ content: string; encoding: 'utf-8' | 'gbk' }>;
  readFileBinary?: (filePath: string) => Promise<{ data: Uint8Array; size: number }>;
  writeFile: (filePath: string, content: string) => Promise<boolean>;
  saveFileAs: (defaultName: string, content: string) => Promise<{ path: string; name: string } | null>;
  createFile: (dirPath: string, fileName: string) => Promise<{ path: string; name: string } | null>;
  createDirectory: (dirPath: string, folderName: string) => Promise<string | null>;
  deleteItem: (itemPath: string) => Promise<boolean>;
  renameItem: (oldPath: string, newName: string) => Promise<string | null>;
  moveItem?: (srcPath: string, destDir: string) => Promise<{ ok: boolean; newPath?: string; error?: string }>;
  readDir: (dirPath: string) => Promise<FileItem[]>;
  listTemplates?: (dirPath: string) => Promise<Array<{ name: string; fileName: string; content: string; path: string }>>;
  ensureDailyNote?: (baseDir: string, relDir: string, fileName: string, initialContent: string) => Promise<{ path: string; name: string; created: boolean }>;
  saveSnapshot?: (filePath: string, content: string) => Promise<{ skipped: boolean; id?: string; count: number } | null>;
  listSnapshots?: (filePath: string) => Promise<Array<{ id: string; createdAt: number; chars: number; hash: string }>>;
  readSnapshot?: (filePath: string, snapshotId: string) => Promise<string | null>;
  scanWorkspaceTags?: (dirPath: string) => Promise<Array<{ tag: string; count: number; files: Array<{ path: string; name: string; relPath: string }> }>>;
  openQuickCapture?: () => Promise<void>;
  setWorkspaceContext?: (payload: { docPath?: string | null; workspacePath?: string | null }) => Promise<void>;
  saveAsset?: (payload: {
    docPath?: string | null;
    workspacePath?: string | null;
    fileName: string;
    base64Data: string;
  }) => Promise<SavedAssetResult>;
  pickImage?: (payload: { docPath?: string | null; workspacePath?: string | null }) => Promise<SavedAssetResult | null>;
  searchWorkspace?: (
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
  replaceInWorkspace?: (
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

  exportPDF: (title: string, options?: { htmlContent?: string; theme?: 'light' | 'dark'; themeStyle?: string; exportPalette?: ExportThemePalette; baseHref?: string }) => Promise<string | null>;
  exportHTML: (title: string, htmlContent: string, options?: { theme?: 'light' | 'dark'; themeStyle?: string; exportPalette?: ExportThemePalette; baseHref?: string }) => Promise<string | null>;
  exportImage: (title: string, options?: { htmlContent?: string; theme?: 'light' | 'dark'; themeStyle?: string; exportPalette?: ExportThemePalette; baseHref?: string; width?: number }) => Promise<string | null>;
  exportText: (title: string, content: string, ext?: string) => Promise<string | null>;
  exportCards?: (title: string, cardsHtml: string[], options?: { theme?: 'light' | 'dark'; baseHref?: string; width?: number }) => Promise<string[] | null>;
  copyRichText?: (html: string, text: string) => Promise<boolean>;

  // 双链与同步中心
  scanWorkspaceLinks?: (dirPath: string) => Promise<{ nodes: ScannedWikiNode[]; edges: ScannedWikiEdge[] }>;
  gitStatus?: (dirPath: string) => Promise<GitStatusResult>;
  gitInit?: (dirPath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitDiff?: (dirPath: string, filePath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitCommit?: (dirPath: string, message: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitPull?: (dirPath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  gitPush?: (dirPath: string) => Promise<{ ok: boolean; stdout: string; stderr: string }>;
  webdavTest?: (cfg: { url: string; username: string; password: string; remoteDir: string }) => Promise<{ ok: boolean; message: string }>;
  webdavPushWorkspace?: (dirPath: string, cfg: { url: string; username: string; password: string; remoteDir: string }) => Promise<{ ok: boolean; uploaded: number; message: string }>;
  webdavPullWorkspace?: (dirPath: string, cfg: { url: string; username: string; password: string; remoteDir: string }) => Promise<{ ok: boolean; downloaded: number; message: string }>;

  // 系统调用
  showItemInFolder: (filePath: string) => void;
  openExternal: (url: string) => Promise<boolean>;
  getInitialFile: () => Promise<string | null>;
  getInitialFileData?: () => Promise<InitialFileData | null>;
  getPortableInfo?: () => Promise<{ isPortable: boolean; dataDir: string }>;
  syncWatchedFiles?: (filePaths: string[]) => Promise<number>;
  onExternalFileChanged?: (callback: (payload: { path: string; event: 'change' | 'removed' }) => void) => () => void;
  onFileOpenedFromSystem: (callback: (filePath: string) => void) => () => void;

  // 软件更新（GitHub Releases）
  checkForUpdates?: () => Promise<UpdateCheckResult>;
  downloadUpdate?: (payload: {
    url: string;
    fileName: string;
    size?: number;
    sha256?: string;
    isCustomInstaller?: boolean;
  }) => Promise<UpdateDownloadResult>;
  cancelUpdateDownload?: () => Promise<boolean>;
  installUpdate?: (filePath?: string) => Promise<{ ok: boolean; error?: string }>;
  openReleasePage?: (url?: string) => Promise<boolean>;
  onUpdateDownloadProgress?: (callback: (progress: UpdateDownloadProgress) => void) => () => void;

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

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
