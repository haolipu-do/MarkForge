/**
 * @file electron/portable.ts
 * @description 绿色便携模式探测与数据目录重定向：检测到 portable.flag / .portable / --portable / data 目录时将 userData 切至程序同级 data/
 * @module Electron 主进程核心
 */
import path from 'path';
import fs from 'fs';

export interface PortableInfo {
  isPortable: boolean;
  dataDir: string;
}

let cachedPortableInfo: PortableInfo | null = null;

/**
 * 在 app.whenReady() 之前探测并启用便携模式，确保所有配置、草稿、缓存与 draft-assets 均随程序目录携带
 */
export function initPortableMode(app: Electron.App): PortableInfo {
  if (cachedPortableInfo) return cachedPortableInfo;

  const defaultDataDir = app.getPath('userData');
  const portableEnvDir = process.env.PORTABLE_EXECUTABLE_DIR?.trim();
  const exeDir = path.dirname(process.execPath);
  const candidateRoot = portableEnvDir || exeDir;

  const hasFlagArg = process.argv.includes('--portable');
  const hasFlagFile =
    fs.existsSync(path.join(candidateRoot, 'portable.flag')) ||
    fs.existsSync(path.join(candidateRoot, '.portable'));
  const hasPackagedDataDir =
    app.isPackaged &&
    fs.existsSync(path.join(candidateRoot, 'data')) &&
    fs.statSync(path.join(candidateRoot, 'data')).isDirectory();

  const shouldEnable = Boolean(portableEnvDir || hasFlagArg || hasFlagFile || hasPackagedDataDir);

  if (shouldEnable) {
    const dataDir = path.join(candidateRoot, 'data');
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      app.setPath('userData', dataDir);
      cachedPortableInfo = { isPortable: true, dataDir };
      return cachedPortableInfo;
    } catch (err) {
      console.warn('[portable] 无法创建或切换便携数据目录，已回退至系统默认路径:', err);
    }
  }

  cachedPortableInfo = { isPortable: false, dataDir: defaultDataDir };
  return cachedPortableInfo;
}

export function getPortableInfo(app: Electron.App): PortableInfo {
  return cachedPortableInfo || { isPortable: false, dataDir: app.getPath('userData') };
}
