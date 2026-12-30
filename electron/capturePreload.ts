/**
 * @file electron/capturePreload.ts
 * @description 全局速记悬浮窗专用极简 preload 桥接脚本
 * @module Electron 主进程核心
 */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('captureAPI', {
  submit: (text: string) => ipcRenderer.invoke('capture:submit', text),
  close: () => ipcRenderer.invoke('capture:close'),
});
