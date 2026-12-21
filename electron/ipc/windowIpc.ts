/**
 * @file electron/ipc/windowIpc.ts
 * @description 注册窗口控制相关 IPC 处理器（最小化、最大化、关闭拦截、置顶状态与开发者工具开关）
 * @module Electron IPC 通信层
 */
import { BrowserWindow, ipcMain, nativeTheme, screen } from 'electron';
import os from 'os';

interface SoftMaxState {
  glassActive: boolean;
  isSoftMaximized: boolean;
  normalBounds: Electron.Rectangle | null;
}

const softMaxStates = new WeakMap<BrowserWindow, SoftMaxState>();

function getSoftMaxState(win: BrowserWindow): SoftMaxState {
  let state = softMaxStates.get(win);
  if (!state) {
    state = { glassActive: false, isSoftMaximized: false, normalBounds: null };
    softMaxStates.set(win, state);
  }
  return state;
}

/**
 * 在 Win11 透明 Acrylic 窗口下使用「工作区软最大化」替代原生 win.maximize()：
 * 留出 1px 安全边距避免触发 DWM 全屏 MPO 接管导致爆闪或回退静态背景图
 */
function applySoftMaximize(win: BrowserWindow, state: SoftMaxState) {
  if (!state.isSoftMaximized) {
    state.normalBounds = win.getBounds();
  }
  const refBounds = state.normalBounds || win.getBounds();
  const wa = screen.getDisplayMatching(refBounds).workArea;
  win.setBounds({
    x: wa.x + 1,
    y: wa.y + 1,
    width: Math.max(640, wa.width - 2),
    height: Math.max(480, wa.height - 2),
  });
  state.isSoftMaximized = true;
}

function restoreFromSoftMaximize(win: BrowserWindow, state: SoftMaxState) {
  if (state.normalBounds) {
    win.setBounds(state.normalBounds);
  }
  state.isSoftMaximized = false;
  state.normalBounds = null;
}

/**
 * 判断当前系统是否支持 Electron 原生 Win11 DWM Acrylic/Mica 背景材质（NT 10.0.22621+ / 22H2+）
 */
function supportsNativeBackdropMaterial(): boolean {
  if (process.platform !== 'win32') return false;
  const parts = os.release().split('.').map(n => parseInt(n, 10));
  return (parts[0] || 0) > 10 || ((parts[0] || 0) === 10 && (parts[2] || 0) >= 22621);
}

/**
 * 注册窗口最小化、最大化、置顶控制及开发者工具开关等桌面窗口 IPC 通道
 */
export function registerWindowIpc(
  getMainWindow: () => BrowserWindow | null,
  setForceClosing: (val: boolean) => void
) {
  ipcMain.handle('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    win?.minimize();
  });

  ipcMain.handle('window:maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win || win.isDestroyed()) return;
    const state = getSoftMaxState(win);

    // 液态玻璃原生透明模式下走工作区软最大化，彻底规避 Win11 DWM 原生最大化爆闪与静态背景图 bug
    if (state.glassActive) {
      if (win.isMaximized()) {
        win.unmaximize();
        applySoftMaximize(win, state);
      } else if (state.isSoftMaximized) {
        restoreFromSoftMaximize(win, state);
      } else {
        applySoftMaximize(win, state);
      }
      return;
    }

    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.handle('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    win?.close();
  });

  ipcMain.handle('window:force-close', () => {
    setForceClosing(true);
    getMainWindow()?.close();
  });

  ipcMain.handle('window:isMaximized', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win || win.isDestroyed()) return false;
    const state = getSoftMaxState(win);
    return Boolean((state.glassActive && state.isSoftMaximized) || win.isMaximized());
  });

  ipcMain.handle('window:setAlwaysOnTop', (event, flag?: boolean) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win) return false;
    const current = win.isAlwaysOnTop();
    const next = flag !== undefined ? flag : !current;
    win.setAlwaysOnTop(next);
    return next;
  });

  ipcMain.handle('window:isAlwaysOnTop', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    return win?.isAlwaysOnTop() ?? false;
  });

  ipcMain.handle('window:toggleDevTools', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win) return false;
    const wasOpened = win.webContents.isDevToolsOpened();
    if (wasOpened) {
      win.webContents.closeDevTools();
      return false;
    }
    win.webContents.openDevTools({ mode: 'right' });
    return true;
  });

  ipcMain.handle('window:isDevToolsOpened', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    return win?.webContents.isDevToolsOpened() ?? false;
  });

  ipcMain.handle(
    'window:setGlassMode',
    (event, payload: { enabled: boolean; theme?: 'light' | 'dark' }) => {
      const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
      const supported = supportsNativeBackdropMaterial() && typeof win?.setBackgroundMaterial === 'function';
      if (!win || win.isDestroyed()) {
        return { supported, active: false, material: 'none' as const };
      }

      const enabled = Boolean(payload?.enabled);
      const theme = payload?.theme === 'light' ? 'light' : 'dark';
      const state = getSoftMaxState(win);

      if (!enabled) {
        state.glassActive = false;
        state.isSoftMaximized = false;
        state.normalBounds = null;
        try {
          if (typeof win.setBackgroundMaterial === 'function') {
            win.setBackgroundMaterial('none');
          }
        } catch {}
        win.setBackgroundColor(theme === 'light' ? '#ffffff' : '#18181b');
        nativeTheme.themeSource = 'system';
        return { supported, active: false, material: 'none' as const };
      }

      if (!supported) {
        state.glassActive = false;
        return { supported: false, active: false, material: 'none' as const };
      }

      try {
        // 若进入液态玻璃时窗口处于原生最大化，立即平滑切至软最大化以防 DWM 爆闪
        const wasMaximized = win.isMaximized();
        nativeTheme.themeSource = theme;
        win.setBackgroundColor('#00000000');
        win.setBackgroundMaterial('acrylic');
        state.glassActive = true;
        if (wasMaximized) {
          win.unmaximize();
          applySoftMaximize(win, state);
        }
        if (typeof win.invalidateShadow === 'function') {
          win.invalidateShadow();
        }
        return { supported: true, active: true, material: 'acrylic' as const };
      } catch (err) {
        console.warn('setGlassMode acrylic fallback:', err);
        state.glassActive = false;
        state.isSoftMaximized = false;
        state.normalBounds = null;
        win.setBackgroundColor(theme === 'light' ? '#ffffff' : '#18181b');
        nativeTheme.themeSource = 'system';
        return { supported: false, active: false, material: 'none' as const };
      }
    }
  );
}
