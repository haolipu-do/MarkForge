/**
 * @file electron/trayAndCapture.ts
 * @description 系统托盘图标与全局速记悬浮窗（Ctrl+Shift+Space 随时唤起，回车追加至工作区 Inbox.md 或用户数据目录 Inbox.md）
 * @module Electron 主进程核心
 */
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, Tray } from 'electron';
import path from 'path';
import fs from 'fs';

let tray: Tray | null = null;
let captureWin: BrowserWindow | null = null;
let registeredShortcut: string | null = null;

const QUICK_CAPTURE_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>MarkForge 速记</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; background: transparent; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; overflow: hidden; }
  .card {
    width: 100%; height: 100%;
    background: #18181b; color: #f4f4f5;
    border: 1px solid #3f3f46; border-radius: 14px;
    display: flex; flex-direction: column;
    padding: 12px 14px; box-shadow: 0 20px 50px rgba(0,0,0,0.55);
  }
  .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; -webkit-app-region: drag; }
  .title { font-size: 12px; font-weight: 600; color: #38bdf8; display: flex; align-items: center; gap: 6px; }
  .hint { font-size: 10px; color: #a1a1aa; -webkit-app-region: no-drag; }
  textarea {
    flex: 1; width: 100%; resize: none; border: 1px solid #2e2e33; border-radius: 8px;
    background: #121214; color: #f4f4f5; padding: 10px; font-size: 13px; line-height: 1.5; outline: none;
  }
  textarea:focus { border-color: #38bdf8; }
  .foot { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; font-size: 11px; color: #a1a1aa; }
  .btns { display: flex; gap: 6px; }
  button {
    border: none; border-radius: 7px; padding: 5px 12px; font-size: 11px; font-weight: 600; cursor: pointer;
  }
  .cancel { background: #27272a; color: #e4e4e7; }
  .cancel:hover { background: #3f3f46; }
  .save { background: #0284c7; color: #fff; }
  .save:hover { background: #0ea5e9; }
</style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div class="title">⚡ MarkForge 全局速记</div>
      <div class="hint">Ctrl+Enter 保存 · Esc 关闭</div>
    </div>
    <textarea id="note" autofocus placeholder="记下此刻的想法、灵感或待办，将自动追加到 Inbox.md..."></textarea>
    <div class="foot">
      <span id="target">保存至 Inbox.md</span>
      <div class="btns">
        <button class="cancel" id="btnCancel">取消</button>
        <button class="save" id="btnSave">写入速记</button>
      </div>
    </div>
  </div>
  <script>
    const note = document.getElementById('note');
    const save = async () => {
      const text = note.value.trim();
      if (!text) return window.captureAPI?.close();
      await window.captureAPI?.submit(text);
      note.value = '';
    };
    document.getElementById('btnSave').onclick = save;
    document.getElementById('btnCancel').onclick = () => window.captureAPI?.close();
    note.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); window.captureAPI?.close(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); save(); }
    });
    window.addEventListener('focus', () => note.focus());
  </script>
</body>
</html>`;

function resolveTrayIconPath(): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(process.resourcesPath || '', 'icon.png'),
    path.join(__dirname, '../resources/icon.ico'),
    path.join(__dirname, '../resources/icon.png'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return '';
}

function getInboxPath(getWorkspaceDir: () => string | null): string {
  const ws = getWorkspaceDir();
  if (ws && fs.existsSync(ws)) {
    return path.join(ws, 'Inbox.md');
  }
  return path.join(app.getPath('userData'), 'Inbox.md');
}

function createOrToggleCaptureWindow(getWorkspaceDir: () => string | null, getMainWindow: () => BrowserWindow | null) {
  if (captureWin && !captureWin.isDestroyed()) {
    if (captureWin.isVisible()) {
      captureWin.hide();
    } else {
      captureWin.center();
      captureWin.show();
      captureWin.focus();
    }
    return;
  }

  captureWin = new BrowserWindow({
    width: 460,
    height: 220,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'capturePreload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  captureWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(QUICK_CAPTURE_HTML)}`);
  captureWin.once('ready-to-show', () => {
    captureWin?.center();
    captureWin?.show();
    captureWin?.focus();
  });
  captureWin.on('blur', () => {
    captureWin?.hide();
  });
  captureWin.on('closed', () => {
    captureWin = null;
  });

  // 避免未使用的参数警告
  void getWorkspaceDir;
  void getMainWindow;
}

export function registerTrayAndCapture(
  getMainWindow: () => BrowserWindow | null,
  getWorkspaceDir: () => string | null,
  onForceQuit: () => void
) {
  ipcMain.handle('capture:submit', async (_event, text: string) => {
    const clean = (text || '').trim();
    if (!clean) return { ok: false };
    const inboxPath = getInboxPath(getWorkspaceDir);
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const entry = `\n- **[${dateStr} ${timeStr}]** ${clean.replace(/\r?\n/g, '\n  ')}\n`;

    try {
      await fs.promises.mkdir(path.dirname(inboxPath), { recursive: true });
      if (!fs.existsSync(inboxPath)) {
        await fs.promises.writeFile(inboxPath, `# Inbox 速记收集箱\n${entry}`, 'utf-8');
      } else {
        await fs.promises.appendFile(inboxPath, entry, 'utf-8');
      }
      captureWin?.hide();
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        win.webContents.send('file:externalChanged', { path: path.resolve(inboxPath), event: 'change' });
      }
      return { ok: true, path: inboxPath };
    } catch (err) {
      console.error('Quick capture append failed:', err);
      return { ok: false };
    }
  });

  ipcMain.handle('capture:close', () => {
    captureWin?.hide();
  });

  ipcMain.handle('capture:open', () => {
    createOrToggleCaptureWindow(getWorkspaceDir, getMainWindow);
  });

  // 注册全局快捷键 Ctrl+Shift+Space 呼出速记窗
  try {
    const accel = 'CommandOrControl+Shift+Space';
    const ok = globalShortcut.register(accel, () => {
      createOrToggleCaptureWindow(getWorkspaceDir, getMainWindow);
    });
    if (ok) registeredShortcut = accel;
  } catch (err) {
    console.warn('[tray] 全局速记快捷键注册失败:', err);
  }

  // 创建系统托盘图标
  try {
    const iconPath = resolveTrayIconPath();
    const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setToolTip('MarkForge 墨拓笔记');

    const showMain = () => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    };

    const menu = Menu.buildFromTemplate([
      { label: '显示主窗口', click: showMain },
      {
        label: '快速速记 (Ctrl+Shift+Space)',
        click: () => createOrToggleCaptureWindow(getWorkspaceDir, getMainWindow),
      },
      { type: 'separator' },
      {
        label: '退出 MarkForge',
        click: () => {
          onForceQuit();
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', showMain);
  } catch (err) {
    console.warn('[tray] 托盘初始化失败:', err);
  }

  app.once('will-quit', () => {
    if (registeredShortcut) {
      try {
        globalShortcut.unregister(registeredShortcut);
      } catch {}
      registeredShortcut = null;
    }
    if (tray) {
      try {
        tray.destroy();
      } catch {}
      tray = null;
    }
    if (captureWin && !captureWin.isDestroyed()) {
      captureWin.destroy();
      captureWin = null;
    }
  });
}
