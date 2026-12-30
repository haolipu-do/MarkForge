/**
 * @file electron/main.ts
 * @description Electron 主进程入口，负责窗口生命周期管理、单实例与冷启动文件打开、Windows 文件关联注册及 IPC 模块挂载
 * @module Electron 主进程核心
 */
import { app, BrowserWindow, ipcMain, net, protocol, session, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { execFile } from 'child_process';
import { pathToFileURL } from 'url';
import {
  readWindowModePreference,
  registerWindowIpc,
  setWindowTransparencyMode,
} from './ipc/windowIpc';
import { registerFileIpc } from './ipc/fileIpc';
import { registerExportIpc } from './ipc/exportIpc';
import { registerInstallerIpc } from './ipc/installerIpc';
import { registerSyncIpc } from './ipc/syncIpc';
import { registerUpdateIpc } from './ipc/updateIpc';
import { resolveFilePathFromArgs } from './ipc/argvPath';
import { decodeTextBuffer, type TextFileEncoding } from './ipc/textEncoding';
import { initPortableMode, getPortableInfo } from './portable';
import { registerTrayAndCapture } from './trayAndCapture';

// 在任何 userData 读取前探测并初始化绿色便携模式
initPortableMode(app);

const IMAGE_ASSET_EXT_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico)$/i;
let activeDocDir: string | null = null;
let activeWorkspaceDir: string | null = null;

/**
 * 更新当前活动文档目录与工作区根目录上下文，供 mf-asset:// 本地图片协议及相对路径重定向解析
 */
export function setActiveAssetContext(docPath?: string | null, workspacePath?: string | null) {
  activeDocDir = docPath ? path.dirname(docPath) : null;
  activeWorkspaceDir = workspacePath || null;
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mf-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let isForceClosing = false;

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
const portableExeName = process.env.PORTABLE_EXECUTABLE_FILE
  ? path.basename(process.env.PORTABLE_EXECUTABLE_FILE).toLowerCase()
  : '';

const isInstallerMode =
  process.argv.includes('--installer') ||
  path.basename(process.execPath).toLowerCase().includes('setup') ||
  path.basename(process.execPath).toLowerCase().includes('installer') ||
  portableExeName.includes('setup') ||
  portableExeName.includes('installer') ||
  portableExeName.includes('安装') ||
  process.env.MARKFORGE_INSTALLER === 'true';

function extractFilePathFromArgv(argv: string[]): string | null {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  return resolveFilePathFromArgs(args);
}

const PLAIN_TEXT_EXT_RE = /\.(txt|log)$/i;
const JSON_EXT_RE = /\.json$/i;
const DOCX_EXT_RE = /\.docx?$/i;
const OPENWITH_REG_SCHEMA = 5;

export interface InitialFileData {
  path: string;
  name: string;
  content?: string;
  encoding?: TextFileEncoding;
  isImage?: boolean;
  isBinary?: boolean;
}

let fileToOpenOnStartup: string | null = extractFilePathFromArgv(process.argv);
let initialFileDataPromise: Promise<InitialFileData | null> | null = null;
let openWithScheduled = false;

function getStartupKind(filePath: string | null): 'img' | 'txt' | 'json' | 'docx' | 'md' | null {
  if (!filePath) return null;
  if (IMAGE_ASSET_EXT_RE.test(filePath)) return 'img';
  if (DOCX_EXT_RE.test(filePath)) return 'docx';
  if (JSON_EXT_RE.test(filePath)) return 'json';
  if (PLAIN_TEXT_EXT_RE.test(filePath)) return 'txt';
  return 'md';
}

async function preloadInitialFileData(filePath: string | null): Promise<InitialFileData | null> {
  if (!filePath) return null;
  const cleanPath = filePath.trim();
  if (!cleanPath) return null;

  try {
    const name = path.basename(cleanPath);
    if (IMAGE_ASSET_EXT_RE.test(cleanPath)) {
      return { path: cleanPath, name, isImage: true };
    }
    if (DOCX_EXT_RE.test(cleanPath)) {
      return { path: cleanPath, name, content: '', encoding: 'utf-8', isBinary: true };
    }

    setActiveAssetContext(cleanPath, null);
    if (PLAIN_TEXT_EXT_RE.test(cleanPath) || JSON_EXT_RE.test(cleanPath)) {
      const buf = await fs.promises.readFile(cleanPath);
      const decoded = decodeTextBuffer(buf);
      return { path: cleanPath, name, content: decoded.content, encoding: decoded.encoding };
    }
    const content = await fs.promises.readFile(cleanPath, 'utf-8');
    return { path: cleanPath, name, content, encoding: 'utf-8' };
  } catch (err) {
    console.warn('preloadInitialFileData warning:', err);
    return null;
  }
}

let frontBoostTimer: ReturnType<typeof setTimeout> | null = null;
let frontBoostRestoreTop = false;

/**
 * 在打开或二次唤醒时无条件将 Electron 窗口提升至最顶层 Z 序，
 * 短暂设置 HWND_TOPMOST 以避免被 Windows 后台焦点限制压在其他应用窗口之后。
 */
function bringWindowToFront(win: BrowserWindow | null) {
  if (!win || win.isDestroyed()) return;

  if (frontBoostTimer) {
    clearTimeout(frontBoostTimer);
    frontBoostTimer = null;
  } else {
    frontBoostRestoreTop = win.isAlwaysOnTop();
  }

  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();

  win.setAlwaysOnTop(true, 'screen-saver');
  win.moveTop();
  win.focus();
  app.focus({ steal: true });

  const shouldRestoreFalse = !frontBoostRestoreTop;
  frontBoostTimer = setTimeout(() => {
    frontBoostTimer = null;
    if (!win.isDestroyed() && shouldRestoreFalse) {
      win.setAlwaysOnTop(false);
      win.moveTop();
      win.focus();
    }
  }, 350);
}

if (!isInstallerMode) {
  const gotTheLock = app.requestSingleInstanceLock();
  if (!gotTheLock) {
    app.quit();
  } else {
    app.on('second-instance', (_event, commandLine) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        bringWindowToFront(mainWindow);
        const filePath = extractFilePathFromArgv(commandLine);
        if (filePath) {
          if (mainWindow.webContents.isLoading()) {
            fileToOpenOnStartup = filePath;
            initialFileDataPromise = preloadInitialFileData(filePath);
          } else {
            mainWindow.webContents.send('file:opened-from-system', filePath);
          }
        }
      }
    });
  }
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  fileToOpenOnStartup = filePath;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.webContents.isLoading()) {
      initialFileDataPromise = preloadInitialFileData(filePath);
    } else {
      mainWindow.webContents.send('file:opened-from-system', filePath);
    }
  }
});

/**
 * 延迟且按需异步同步 Windows「打开方式」与文件图标注册表项：
 * 1. 先核对 userData 中的路径/版本标记缓存，命中则直接跳过（0ms、零子进程）；
 * 2. 未命中时在窗口渲染完毕后异步执行 PowerShell 刷新，避免阻塞冷启动首屏。
 */
function scheduleWindowsOpenWithRegistration() {
  if (process.platform !== 'win32' || isDev || isInstallerMode || openWithScheduled) return;
  openWithScheduled = true;

  setTimeout(async () => {
    try {
      const currentExe = process.execPath;
      const resDir = path.join(path.dirname(currentExe), 'resources');
      const fileIconPath = fs.existsSync(path.join(resDir, 'file-icon.ico'))
        ? path.join(resDir, 'file-icon.ico')
        : (fs.existsSync(path.join(resDir, 'icon.ico')) ? path.join(resDir, 'icon.ico') : currentExe);
      const txtFileIconPath = fs.existsSync(path.join(resDir, 'txt-file-icon.ico'))
        ? path.join(resDir, 'txt-file-icon.ico')
        : fileIconPath;
      const docxFileIconPath = fs.existsSync(path.join(resDir, 'docx-file-icon.ico'))
        ? path.join(resDir, 'docx-file-icon.ico')
        : fileIconPath;
      const jsonFileIconPath = fs.existsSync(path.join(resDir, 'json-file-icon.ico'))
        ? path.join(resDir, 'json-file-icon.ico')
        : fileIconPath;

      const markerPath = path.join(app.getPath('userData'), 'openwith-reg.json');
      const expectedMarker = {
        schema: OPENWITH_REG_SCHEMA,
        version: app.getVersion(),
        exePath: currentExe,
        fileIconPath,
        txtFileIconPath,
        docxFileIconPath,
        jsonFileIconPath,
      };

      try {
        const raw = await fs.promises.readFile(markerPath, 'utf-8');
        const cached = JSON.parse(raw);
        if (
          cached &&
          cached.schema === expectedMarker.schema &&
          cached.version === expectedMarker.version &&
          cached.exePath === expectedMarker.exePath &&
          cached.fileIconPath === expectedMarker.fileIconPath &&
          cached.txtFileIconPath === expectedMarker.txtFileIconPath &&
          cached.docxFileIconPath === expectedMarker.docxFileIconPath &&
          cached.jsonFileIconPath === expectedMarker.jsonFileIconPath
        ) {
          return;
        }
      } catch {}

      const ps = `
$appKey = 'HKCU:\\Software\\Classes\\Applications\\MarkForge.exe';
if (-not (Test-Path $appKey)) { New-Item -Path $appKey -Force | Out-Null };
Set-ItemProperty -Path $appKey -Name 'FriendlyAppName' -Value 'MarkForge';

$appIcon = Join-Path $appKey 'DefaultIcon';
if (-not (Test-Path $appIcon)) { New-Item -Path $appIcon -Force | Out-Null };
Set-ItemProperty -Path $appIcon -Name '(Default)' -Value ('"' + '${fileIconPath.replace(/'/g, "''")}' + '",0');

$cmdKey = Join-Path $appKey 'shell\\open\\command';
if (-not (Test-Path $cmdKey)) { New-Item -Path $cmdKey -Force | Out-Null };
Set-ItemProperty -Path $cmdKey -Name '(Default)' -Value ('"' + '${currentExe.replace(/'/g, "''")}' + '" "%1"');

$supKey = Join-Path $appKey 'SupportedTypes';
if (-not (Test-Path $supKey)) { New-Item -Path $supKey -Force | Out-Null };
Set-ItemProperty -Path $supKey -Name '.md' -Value '';
Set-ItemProperty -Path $supKey -Name '.markdown' -Value '';
Remove-ItemProperty -Path $supKey -Name '.txt' -ErrorAction SilentlyContinue;
Remove-ItemProperty -Path $supKey -Name '.log' -ErrorAction SilentlyContinue;

$progKey = 'HKCU:\\Software\\Classes\\MarkForge.Document';
if (-not (Test-Path $progKey)) { New-Item -Path $progKey -Force | Out-Null };
Set-ItemProperty -Path $progKey -Name '(Default)' -Value 'Markdown 文档';
$progIcon = Join-Path $progKey 'DefaultIcon';
if (-not (Test-Path $progIcon)) { New-Item -Path $progIcon -Force | Out-Null };
Set-ItemProperty -Path $progIcon -Name '(Default)' -Value ('"' + '${fileIconPath.replace(/'/g, "''")}' + '",0');
$progCmd = Join-Path $progKey 'shell\\open\\command';
if (-not (Test-Path $progCmd)) { New-Item -Path $progCmd -Force | Out-Null };
Set-ItemProperty -Path $progCmd -Name '(Default)' -Value ('"' + '${currentExe.replace(/'/g, "''")}' + '" "%1"');

$txtProgKey = 'HKCU:\\Software\\Classes\\MarkForge.TextDocument';
if (-not (Test-Path $txtProgKey)) { New-Item -Path $txtProgKey -Force | Out-Null };
Set-ItemProperty -Path $txtProgKey -Name '(Default)' -Value '纯文本文档';
$txtProgIcon = Join-Path $txtProgKey 'DefaultIcon';
if (-not (Test-Path $txtProgIcon)) { New-Item -Path $txtProgIcon -Force | Out-Null };
Set-ItemProperty -Path $txtProgIcon -Name '(Default)' -Value ('"' + '${txtFileIconPath.replace(/'/g, "''")}' + '",0');
$txtProgCmd = Join-Path $txtProgKey 'shell\\open\\command';
if (-not (Test-Path $txtProgCmd)) { New-Item -Path $txtProgCmd -Force | Out-Null };
Set-ItemProperty -Path $txtProgCmd -Name '(Default)' -Value ('"' + '${currentExe.replace(/'/g, "''")}' + '" "%1"');

foreach ($ext in @('.md', '.markdown')) {
  $ow = "HKCU:\\Software\\Classes\\$ext\\OpenWithProgids";
  if (-not (Test-Path $ow)) { New-Item -Path $ow -Force | Out-Null };
  Set-ItemProperty -Path $ow -Name 'MarkForge.Document' -Value '';
};
foreach ($ext in @('.txt', '.log')) {
  $ow = "HKCU:\\Software\\Classes\\$ext\\OpenWithProgids";
  if (-not (Test-Path $ow)) { New-Item -Path $ow -Force | Out-Null };
  Set-ItemProperty -Path $ow -Name 'MarkForge.TextDocument' -Value '';
};

$jsonProgKey = 'HKCU:\\Software\\Classes\\MarkForge.JsonDocument';
if (-not (Test-Path $jsonProgKey)) { New-Item -Path $jsonProgKey -Force | Out-Null };
Set-ItemProperty -Path $jsonProgKey -Name '(Default)' -Value 'JSON 文档';
$jsonProgIcon = Join-Path $jsonProgKey 'DefaultIcon';
if (-not (Test-Path $jsonProgIcon)) { New-Item -Path $jsonProgIcon -Force | Out-Null };
Set-ItemProperty -Path $jsonProgIcon -Name '(Default)' -Value ('"' + '${jsonFileIconPath.replace(/'/g, "''")}' + '",0');
$jsonProgCmd = Join-Path $jsonProgKey 'shell\\open\\command';
if (-not (Test-Path $jsonProgCmd)) { New-Item -Path $jsonProgCmd -Force | Out-Null };
Set-ItemProperty -Path $jsonProgCmd -Name '(Default)' -Value ('"' + '${currentExe.replace(/'/g, "''")}' + '" "%1"');
$owJson = 'HKCU:\\Software\\Classes\\.json\\OpenWithProgids';
if (-not (Test-Path $owJson)) { New-Item -Path $owJson -Force | Out-Null };
Set-ItemProperty -Path $owJson -Name 'MarkForge.JsonDocument' -Value '';

$docxProgKey = 'HKCU:\\Software\\Classes\\MarkForge.WordDocument';
if (-not (Test-Path $docxProgKey)) { New-Item -Path $docxProgKey -Force | Out-Null };
Set-ItemProperty -Path $docxProgKey -Name '(Default)' -Value 'Word 文档 (只读预览)';
$docxProgIcon = Join-Path $docxProgKey 'DefaultIcon';
if (-not (Test-Path $docxProgIcon)) { New-Item -Path $docxProgIcon -Force | Out-Null };
Set-ItemProperty -Path $docxProgIcon -Name '(Default)' -Value ('"' + '${docxFileIconPath.replace(/'/g, "''")}' + '",0');
$docxProgCmd = Join-Path $docxProgKey 'shell\\open\\command';
if (-not (Test-Path $docxProgCmd)) { New-Item -Path $docxProgCmd -Force | Out-Null };
Set-ItemProperty -Path $docxProgCmd -Name '(Default)' -Value ('"' + '${currentExe.replace(/'/g, "''")}' + '" "%1"');
$owDocx = 'HKCU:\\Software\\Classes\\.docx\\OpenWithProgids';
if (-not (Test-Path $owDocx)) { New-Item -Path $owDocx -Force | Out-Null };
Set-ItemProperty -Path $owDocx -Name 'MarkForge.WordDocument' -Value '';

$mui = 'HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache';
if (Test-Path $mui) {
  Set-ItemProperty -Path $mui -Name ('${currentExe.replace(/'/g, "''")}' + '.FriendlyAppName') -Value 'MarkForge' -ErrorAction SilentlyContinue;
  Set-ItemProperty -Path $mui -Name ('${currentExe.replace(/'/g, "''")}' + '.ApplicationCompany') -Value 'MarkForge Team' -ErrorAction SilentlyContinue;
}
`;
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
        { windowsHide: true },
        (err) => {
          if (err) {
            console.warn('registerWindowsOpenWith warning:', err);
          } else {
            fs.promises.writeFile(markerPath, JSON.stringify(expectedMarker), 'utf-8').catch(() => {});
          }
        }
      );
    } catch (err) {
      console.warn('scheduleWindowsOpenWithRegistration warning:', err);
    }
  }, 1800);
}

function attachSharedWebContentsHandlers(win: BrowserWindow) {
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      if (win.webContents.isDevToolsOpened()) {
        win.webContents.closeDevTools();
      } else {
        win.webContents.openDevTools({ mode: 'right' });
      }
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:'))) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });

  win.webContents.on('devtools-opened', () => {
    win.webContents.send('window:devtools-changed', true);
  });

  win.webContents.on('devtools-closed', () => {
    win.webContents.send('window:devtools-changed', false);
  });

  win.on('closed', () => {
    mainWindow = null;
  });
}

function createInstallerWindow() {
  mainWindow = new BrowserWindow({
    width: 800,
    height: 500,
    useContentSize: true,
    frame: false,
    transparent: true,
    resizable: false,
    center: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: false,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(`${process.env.VITE_DEV_SERVER_URL}#installer`);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'installer' });
  }

  mainWindow.once('ready-to-show', () => {
    bringWindowToFront(mainWindow);
  });

  attachSharedWebContentsHandlers(mainWindow);
}

function createWindow() {
  const winMode = readWindowModePreference();
  const useTransparent = winMode.transparent;
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    // 常规主题使用原生不透明窗口以获得零闪屏缩放与最大化动画；液态玻璃模式按需重启启用透明窗口
    transparent: useTransparent,
    backgroundColor: useTransparent ? '#00000000' : (winMode.theme === 'light' ? '#ffffff' : '#18181b'),
    hasShadow: true,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: false,
    },
  });
  setWindowTransparencyMode(mainWindow, useTransparent, winMode.theme);

  const startupKind = getStartupKind(fileToOpenOnStartup);
  const query = startupKind ? { startup: startupKind } : undefined;

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    const devUrl = startupKind
      ? `${process.env.VITE_DEV_SERVER_URL}?startup=${startupKind}`
      : process.env.VITE_DEV_SERVER_URL;
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'), query ? { query } : undefined);
  }

  let hasBroughtToFront = false;
  mainWindow.once('ready-to-show', () => {
    hasBroughtToFront = true;
    bringWindowToFront(mainWindow);
  });

  mainWindow.webContents.once('did-finish-load', () => {
    if (!hasBroughtToFront) {
      hasBroughtToFront = true;
      bringWindowToFront(mainWindow);
    }
    scheduleWindowsOpenWithRegistration();
  });

  mainWindow.on('close', (e) => {
    if (isForceClosing) return;
    e.preventDefault();
    mainWindow?.webContents.send('window:try-close');
  });

  attachSharedWebContentsHandlers(mainWindow);
}

ipcMain.handle('app:getPortableInfo', () => getPortableInfo(app));

ipcMain.handle('app:getInitialFile', () => {
  const file = fileToOpenOnStartup;
  fileToOpenOnStartup = null;
  initialFileDataPromise = null;
  return file;
});

ipcMain.handle('app:getInitialFileData', async () => {
  const file = fileToOpenOnStartup;
  const pending = initialFileDataPromise;
  fileToOpenOnStartup = null;
  initialFileDataPromise = null;
  if (pending) return pending;
  if (file) return preloadInitialFileData(file);
  return null;
});

registerWindowIpc(() => mainWindow, (val) => { isForceClosing = val; });
registerFileIpc(() => mainWindow, setActiveAssetContext);
registerExportIpc(() => mainWindow);
registerInstallerIpc(isInstallerMode, () => mainWindow, (val) => { isForceClosing = val; }, createWindow);
registerSyncIpc();
registerUpdateIpc(() => mainWindow, (val) => { isForceClosing = val; });

function resolveDiskImageCandidate(requestUrl: string): string | null {
  try {
    if (!activeDocDir && !activeWorkspaceDir) return null;
    const parsed = new URL(requestUrl);
    let relPath = '';

    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      relPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '');
    } else if (parsed.protocol === 'file:') {
      let fsPath = decodeURIComponent(parsed.pathname);
      if (/^\/[a-zA-Z]:/.test(fsPath)) fsPath = fsPath.slice(1);
      const distRoot = path.resolve(__dirname, '../dist');
      const normalizedDist = distRoot.replace(/\\/g, '/').toLowerCase();
      const normalizedFs = fsPath.replace(/\\/g, '/');
      if (normalizedFs.toLowerCase().startsWith(normalizedDist + '/')) {
        relPath = normalizedFs.slice(normalizedDist.length + 1);
      } else if (IMAGE_ASSET_EXT_RE.test(fsPath) && fs.existsSync(fsPath)) {
        return fsPath;
      }
    }

    if (!relPath || relPath.startsWith('vditor/') || relPath.startsWith('@') || relPath.startsWith('src/')) {
      return null;
    }
    if (!IMAGE_ASSET_EXT_RE.test(relPath)) return null;

    for (const baseDir of [activeDocDir, activeWorkspaceDir]) {
      if (!baseDir) continue;
      const candidate = path.resolve(baseDir, relPath);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  } catch {}
  return null;
}

app.whenReady().then(() => {
  protocol.handle('mf-asset', (request) => {
    try {
      const url = new URL(request.url);
      const rawPath = url.searchParams.get('path');
      if (rawPath) {
        const resolved = path.resolve(rawPath);
        if (IMAGE_ASSET_EXT_RE.test(resolved) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          return net.fetch(pathToFileURL(resolved).href);
        }
      }
    } catch {}
    return new Response('Not Found', { status: 404 });
  });

  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://localhost:*/*', 'file://*/*'] },
    (details, callback) => {
      if (details.resourceType === 'image') {
        const diskPath = resolveDiskImageCandidate(details.url);
        if (diskPath) {
          callback({ redirectURL: `mf-asset://local/?path=${encodeURIComponent(diskPath)}` });
          return;
        }
      }
      callback({});
    }
  );

  if (isInstallerMode) {
    createInstallerWindow();
  } else {
    if (fileToOpenOnStartup) {
      initialFileDataPromise = preloadInitialFileData(fileToOpenOnStartup);
    }
    createWindow();
    registerTrayAndCapture(
      () => mainWindow,
      () => activeWorkspaceDir,
      () => { isForceClosing = true; }
    );
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      if (isInstallerMode) createInstallerWindow();
      else createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
