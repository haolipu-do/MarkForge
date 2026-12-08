/**
 * @file electron/main.ts
 * @description Electron 主进程入口，负责窗口生命周期管理、单实例与冷启动文件打开、Windows 文件关联注册及 IPC 模块挂载
 * @module Electron 主进程核心
 */
import { app, BrowserWindow, ipcMain, net, protocol, session, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import { registerWindowIpc } from './ipc/windowIpc';
import { registerFileIpc } from './ipc/fileIpc';
import { registerExportIpc } from './ipc/exportIpc';
import { registerInstallerIpc } from './ipc/installerIpc';
import { registerSyncIpc } from './ipc/syncIpc';
import { resolveFilePathFromArgs } from './ipc/argvPath';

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

let fileToOpenOnStartup: string | null = extractFilePathFromArgv(process.argv);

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
        if (filePath) mainWindow.webContents.send('file:opened-from-system', filePath);
      }
    });
  }
}

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  fileToOpenOnStartup = filePath;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('file:opened-from-system', filePath);
  }
});

function registerWindowsOpenWith() {
  if (process.platform !== 'win32' || isDev || isInstallerMode) return;
  try {
    const currentExe = process.execPath;
    const resDir = path.join(path.dirname(currentExe), 'resources');
    const fileIconPath = fs.existsSync(path.join(resDir, 'file-icon.ico'))
      ? path.join(resDir, 'file-icon.ico')
      : (fs.existsSync(path.join(resDir, 'icon.ico')) ? path.join(resDir, 'icon.ico') : currentExe);
    const txtFileIconPath = fs.existsSync(path.join(resDir, 'txt-file-icon.ico'))
      ? path.join(resDir, 'txt-file-icon.ico')
      : fileIconPath;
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

$mui = 'HKCU:\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache';
if (Test-Path $mui) {
  Set-ItemProperty -Path $mui -Name ('${currentExe.replace(/'/g, "''")}' + '.FriendlyAppName') -Value 'MarkForge' -ErrorAction SilentlyContinue;
  Set-ItemProperty -Path $mui -Name ('${currentExe.replace(/'/g, "''")}' + '.ApplicationCompany') -Value 'MarkForge Team' -ErrorAction SilentlyContinue;
}
`;
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { windowsHide: true }
    );
  } catch (err) {
    console.warn('registerWindowsOpenWith warning:', err);
  }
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
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    frame: false,
    backgroundColor: '#18181B',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: false,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    bringWindowToFront(mainWindow);
  });

  mainWindow.webContents.once('did-finish-load', () => {
    bringWindowToFront(mainWindow);
  });

  mainWindow.on('close', (e) => {
    if (isForceClosing) return;
    e.preventDefault();
    mainWindow?.webContents.send('window:try-close');
  });

  attachSharedWebContentsHandlers(mainWindow);
}

ipcMain.handle('app:getInitialFile', () => {
  const file = fileToOpenOnStartup;
  fileToOpenOnStartup = null;
  return file;
});

registerWindowIpc(() => mainWindow, (val) => { isForceClosing = val; });
registerFileIpc(() => mainWindow, setActiveAssetContext);
registerExportIpc(() => mainWindow);
registerInstallerIpc(isInstallerMode, () => mainWindow, (val) => { isForceClosing = val; }, createWindow);
registerSyncIpc();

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

  registerWindowsOpenWith();
  if (isInstallerMode) {
    createInstallerWindow();
  } else {
    createWindow();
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
