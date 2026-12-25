/**
 * @file electron/ipc/windowIpc.ts
 * @description 注册窗口控制相关 IPC 处理器（最小化、最大化、关闭拦截、置顶状态与开发者工具开关）
 * @module Electron IPC 通信层
 */
import { app, BrowserWindow, ipcMain, nativeTheme, screen } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface WindowModePreference {
  transparent: boolean;
  theme: 'light' | 'dark';
}

function getWindowModeFilePath(): string {
  return path.join(app.getPath('userData'), 'window-mode.json');
}

export function readWindowModePreference(): WindowModePreference {
  try {
    const file = getWindowModeFilePath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      return {
        transparent: Boolean(parsed?.transparent),
        theme: parsed?.theme === 'light' ? 'light' : 'dark',
      };
    }
  } catch {}
  return { transparent: false, theme: 'dark' };
}

function writeWindowModePreference(pref: WindowModePreference): void {
  try {
    const file = getWindowModeFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(pref), 'utf8');
  } catch {}
}

interface SoftMaxState {
  windowIsTransparent: boolean;
  glassActive: boolean;
  isSoftMaximized: boolean;
  normalBounds: Electron.Rectangle | null;
  solidBgColor: string;
  appliedBgColor: string | null;
}

const softMaxStates = new WeakMap<BrowserWindow, SoftMaxState>();

function getSoftMaxState(win: BrowserWindow): SoftMaxState {
  let state = softMaxStates.get(win);
  if (!state) {
    state = {
      windowIsTransparent: false,
      glassActive: false,
      isSoftMaximized: false,
      normalBounds: null,
      solidBgColor: '#18181b',
      appliedBgColor: null,
    };
    softMaxStates.set(win, state);
  }
  return state;
}

export function setWindowTransparencyMode(
  win: BrowserWindow,
  isTransparent: boolean,
  theme: 'light' | 'dark'
) {
  const state = getSoftMaxState(win);
  state.windowIsTransparent = isTransparent;
  state.solidBgColor = theme === 'light' ? '#ffffff' : '#18181b';
  state.appliedBgColor = isTransparent ? '#00000000' : state.solidBgColor;
}

function syncSolidBgIfNeeded(win: BrowserWindow, state: SoftMaxState) {
  if (state.glassActive) return;
  if (state.appliedBgColor === state.solidBgColor) return;
  try {
    win.setBackgroundColor(state.solidBgColor);
    state.appliedBgColor = state.solidBgColor;
  } catch {}
}

function isNearWorkArea(bounds: Electron.Rectangle, wa: Electron.Rectangle): boolean {
  return bounds.width >= wa.width - 16 && bounds.height >= wa.height - 16;
}

function getSafeCenteredBounds(wa: Electron.Rectangle): Electron.Rectangle {
  const width = Math.min(1280, Math.max(960, Math.round(wa.width * 0.8)));
  const height = Math.min(800, Math.max(600, Math.round(wa.height * 0.8)));
  return {
    x: wa.x + Math.round((wa.width - width) / 2),
    y: wa.y + Math.round((wa.height - height) / 2),
    width,
    height,
  };
}

function getSoftMaxBounds(wa: Electron.Rectangle, glassActive: boolean): Electron.Rectangle {
  if (glassActive) {
    return {
      x: wa.x + 1,
      y: wa.y + 1,
      width: Math.max(640, wa.width - 2),
      height: Math.max(480, wa.height - 2),
    };
  }
  return {
    x: wa.x,
    y: wa.y,
    width: Math.max(640, wa.width),
    height: Math.max(480, wa.height),
  };
}

/**
 * 在无边框透明窗口下统一使用「工作区软最大化」替代原生 win.maximize()：
 * - 常规主题精确贴齐 display.workArea 四边（0px 缝隙）
 * - 液态玻璃原生 Acrylic 四边各内缩 1px，避免 Win11 DWM 全屏 MPO 接管导致爆闪
 */
function applySoftMaximize(
  win: BrowserWindow,
  state: SoftMaxState,
  preferredNormalBounds?: Electron.Rectangle | null
) {
  const current = win.getBounds();
  const wa = screen.getDisplayMatching(preferredNormalBounds || current).workArea;

  if (preferredNormalBounds && !isNearWorkArea(preferredNormalBounds, wa)) {
    state.normalBounds = preferredNormalBounds;
  } else if (!state.isSoftMaximized) {
    if (!isNearWorkArea(current, wa)) {
      state.normalBounds = current;
    } else {
      const nativeNormal = typeof win.getNormalBounds === 'function' ? win.getNormalBounds() : null;
      state.normalBounds = nativeNormal && !isNearWorkArea(nativeNormal, wa) ? nativeNormal : null;
    }
  }

  syncSolidBgIfNeeded(win, state);
  win.setBounds(getSoftMaxBounds(wa, state.glassActive));
  state.isSoftMaximized = true;
}

function restoreFromSoftMaximize(win: BrowserWindow, state: SoftMaxState) {
  const wa = screen.getDisplayMatching(win.getBounds()).workArea;
  const nativeNormal = typeof win.getNormalBounds === 'function' ? win.getNormalBounds() : null;
  const target =
    (state.normalBounds && !isNearWorkArea(state.normalBounds, wa) ? state.normalBounds : null) ||
    (nativeNormal && !isNearWorkArea(nativeNormal, wa) ? nativeNormal : null) ||
    getSafeCenteredBounds(wa);

  state.isSoftMaximized = false;
  state.normalBounds = null;
  try {
    if (win.isMaximized()) {
      win.unmaximize();
    }
  } catch {}
  win.setBounds(target);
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

    // 常规不透明窗口走 Windows 原生 win.maximize()/unmaximize()，零闪屏且保留原生缩放动画
    if (!state.windowIsTransparent) {
      if (win.isMaximized()) {
        win.unmaximize();
      } else {
        win.maximize();
      }
      return;
    }

    // 液态玻璃透明窗口统一走工作区软最大化/还原，并结合 isNearWorkArea 兜底判定
    const bounds = win.getBounds();
    const wa = screen.getDisplayMatching(bounds).workArea;
    if (win.isMaximized() || state.isSoftMaximized || isNearWorkArea(bounds, wa)) {
      restoreFromSoftMaximize(win, state);
    } else {
      applySoftMaximize(win, state);
    }
  });

  ipcMain.handle('window:relaunch', () => {
    app.relaunch();
    getMainWindow()?.close();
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
    if (!state.windowIsTransparent) {
      return win.isMaximized();
    }
    const bounds = win.getBounds();
    const wa = screen.getDisplayMatching(bounds).workArea;
    return Boolean(state.isSoftMaximized || win.isMaximized() || isNearWorkArea(bounds, wa));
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
        state.solidBgColor = theme === 'light' ? '#ffffff' : '#18181b';
        writeWindowModePreference({ transparent: false, theme });
        // 保留 isSoftMaximized 与 normalBounds，避免从液态玻璃切回常规主题后窗口被困在最大化状态
        try {
          if (typeof win.setBackgroundMaterial === 'function') {
            win.setBackgroundMaterial('none');
          }
        } catch {}
        syncSolidBgIfNeeded(win, state);
        nativeTheme.themeSource = 'system';
        if (state.windowIsTransparent) {
          const curBounds = win.getBounds();
          const wa = screen.getDisplayMatching(curBounds).workArea;
          if (!win.isMaximized() && (state.isSoftMaximized || isNearWorkArea(curBounds, wa))) {
            win.setBounds(getSoftMaxBounds(wa, false));
            state.isSoftMaximized = true;
          }
        }
        return {
          supported,
          active: false,
          material: 'none' as const,
          needsRestart: state.windowIsTransparent,
        };
      }

      writeWindowModePreference({ transparent: true, theme });

      if (!supported) {
        state.glassActive = false;
        return { supported: false, active: false, material: 'none' as const, needsRestart: false };
      }

      // 当前是不透明原生窗口：先保存偏好，提示重启切换为透明 Acrylic 窗口
      if (!state.windowIsTransparent) {
        state.glassActive = false;
        return { supported: true, active: false, material: 'none' as const, needsRestart: true };
      }

      try {
        // 若进入液态玻璃时窗口处于最大化，先捕获真实还原尺寸再切至 1px 内缩软最大化以防 DWM 爆闪
        const wasMaximized = win.isMaximized();
        const curBounds = win.getBounds();
        const wa = screen.getDisplayMatching(curBounds).workArea;
        const wasSoftMax = state.isSoftMaximized || isNearWorkArea(curBounds, wa);
        const savedNativeNormal =
          wasMaximized && typeof win.getNormalBounds === 'function' ? win.getNormalBounds() : null;
        nativeTheme.themeSource = theme;
        win.setBackgroundColor('#00000000');
        state.appliedBgColor = '#00000000';
        win.setBackgroundMaterial('acrylic');
        state.glassActive = true;
        if (wasMaximized) {
          win.unmaximize();
          applySoftMaximize(win, state, savedNativeNormal);
        } else if (wasSoftMax) {
          win.setBounds(getSoftMaxBounds(wa, true));
          state.isSoftMaximized = true;
        }
        if (typeof win.invalidateShadow === 'function') {
          win.invalidateShadow();
        }
        return { supported: true, active: true, material: 'acrylic' as const, needsRestart: false };
      } catch (err) {
        console.warn('setGlassMode acrylic fallback:', err);
        state.glassActive = false;
        state.isSoftMaximized = false;
        state.normalBounds = null;
        win.setBackgroundColor(theme === 'light' ? '#ffffff' : '#18181b');
        state.appliedBgColor = theme === 'light' ? '#ffffff' : '#18181b';
        nativeTheme.themeSource = 'system';
        return { supported: false, active: false, material: 'none' as const, needsRestart: false };
      }
    }
  );
}
