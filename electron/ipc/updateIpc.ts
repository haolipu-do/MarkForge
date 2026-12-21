/**
 * @file electron/ipc/updateIpc.ts
 * @description 基于 GitHub Releases 的应用内检查更新、流式下载（支持系统代理与进度推送）及拉起安装器覆盖升级 IPC 模块
 * @module Electron IPC 通信层
 */
import { app, BrowserWindow, ipcMain, net, shell } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_PAGE_URL,
  compareVersions,
  isTrustedDownloadUrl,
  isTrustedReleasePageUrl,
  normalizeVersion,
  sanitizeAssetFileName,
  selectInstallerAsset,
  type GitHubReleaseAsset,
  type SelectedInstallerAsset,
} from './updateHelpers';

export interface UpdateCheckResult {
  ok: boolean;
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  releaseUrl: string;
  asset?: SelectedInstallerAsset | null;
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

export interface UpdateDownloadRequest {
  url: string;
  fileName: string;
  size?: number;
  sha256?: string;
  isCustomInstaller?: boolean;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

const CHECK_TIMEOUT_MS = 15_000;
const PROGRESS_THROTTLE_MS = 100;

let activeDownloadController: AbortController | null = null;
let lastDownloadedUpdate: { filePath: string; isCustomInstaller: boolean } | null = null;

function getUpdatesTempDir(): string {
  return path.join(app.getPath('temp'), 'markforge-updates');
}

function getCurrentAppVersion(): string {
  return normalizeVersion(app.getVersion() || '0.0.0');
}

function getUserAgent(): string {
  return `MarkForge/${getCurrentAppVersion()}`;
}

function safeSendProgress(win: BrowserWindow | null, progress: UpdateDownloadProgress) {
  if (!win || win.isDestroyed()) return;
  try {
    win.webContents.send('update:download-progress', progress);
  } catch {}
}

/**
 * 注册软件更新相关 IPC 通道
 */
export function registerUpdateIpc(
  getMainWindow: () => BrowserWindow | null,
  setForceClosing: (val: boolean) => void
) {
  ipcMain.handle('update:check', async (): Promise<UpdateCheckResult> => {
    const currentVersion = getCurrentAppVersion();
    const checkedAt = new Date().toISOString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

    try {
      const response = await net.fetch(GITHUB_RELEASES_API_URL, {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': getUserAgent(),
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: controller.signal,
      });

      if (response.status === 404) {
        return {
          ok: false,
          hasUpdate: false,
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          checkedAt,
          errorCode: 'no-release',
          error: '暂未检测到已发布的正式版本，请确认 GitHub Releases 中已发布 Release。',
        };
      }

      if (response.status === 403 || response.status === 429) {
        return {
          ok: false,
          hasUpdate: false,
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          checkedAt,
          errorCode: 'rate-limit',
          error: 'GitHub API 访问频率受限，请稍后再试或直接前往 Releases 页面查看。',
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          hasUpdate: false,
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          checkedAt,
          errorCode: 'http',
          error: `检查更新失败（HTTP ${response.status}），请稍后重试。`,
        };
      }

      const payload = (await response.json()) as GitHubReleasePayload;
      const latestVersion = normalizeVersion(payload.tag_name || '');
      if (!latestVersion) {
        return {
          ok: false,
          hasUpdate: false,
          currentVersion,
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          checkedAt,
          errorCode: 'no-release',
          error: '未获取到有效的版本标签（tag_name），请检查 GitHub Release 配置。',
        };
      }

      const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
      const releaseUrl =
        payload.html_url && isTrustedReleasePageUrl(payload.html_url)
          ? payload.html_url
          : GITHUB_RELEASES_PAGE_URL;
      const asset = selectInstallerAsset(payload.assets || []);

      return {
        ok: true,
        hasUpdate,
        currentVersion,
        latestVersion,
        releaseName: payload.name || `v${latestVersion}`,
        releaseNotes: payload.body || '',
        publishedAt: payload.published_at || '',
        releaseUrl,
        asset,
        checkedAt,
      };
    } catch (err: any) {
      const isTimeout = err?.name === 'AbortError' || /abort|timeout/i.test(String(err?.message || ''));
      return {
        ok: false,
        hasUpdate: false,
        currentVersion,
        releaseUrl: GITHUB_RELEASES_PAGE_URL,
        checkedAt,
        errorCode: isTimeout ? 'timeout' : 'network',
        error: isTimeout
          ? '连接 GitHub Releases 超时，请检查网络或代理设置后重试。'
          : '无法连接到 GitHub Releases，请检查网络连接（国内环境可开启代理或点击前往网页下载）。',
      };
    } finally {
      clearTimeout(timer);
    }
  });

  ipcMain.handle('update:download', async (event, req: UpdateDownloadRequest): Promise<UpdateDownloadResult> => {
    if (!req || !req.url || !isTrustedDownloadUrl(req.url)) {
      return { ok: false, error: '无效或不受信任的安装包下载地址。' };
    }

    // 取消可能存在的上一个下载任务
    if (activeDownloadController) {
      activeDownloadController.abort();
      activeDownloadController = null;
    }

    const controller = new AbortController();
    activeDownloadController = controller;

    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    const safeName = sanitizeAssetFileName(req.fileName);
    const tempDir = getUpdatesTempDir();
    const finalPath = path.join(tempDir, safeName);
    const partPath = `${finalPath}.part`;

    let writeStream: fs.WriteStream | null = null;

    try {
      await fs.promises.mkdir(tempDir, { recursive: true });
      try {
        await fs.promises.unlink(partPath);
      } catch {}

      const response = await net.fetch(req.url, {
        method: 'GET',
        headers: {
          'User-Agent': getUserAgent(),
        },
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        return {
          ok: false,
          error: `安装包下载失败（HTTP ${response.status}），请重试或前往 Releases 网页下载。`,
        };
      }

      const headerLen = parseInt(response.headers.get('content-length') || '0', 10);
      const total = headerLen > 0 ? headerLen : Number(req.size) || 0;
      const hash = req.sha256 ? crypto.createHash('sha256') : null;

      writeStream = fs.createWriteStream(partPath);
      const reader = response.body.getReader();

      let received = 0;
      let lastEmitTime = 0;
      let speedWindowBytes = 0;
      let speedWindowStart = Date.now();
      let lastSpeedBps = 0;

      safeSendProgress(win, { received: 0, total, percent: 0, speedBps: 0 });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        const buf = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
        if (hash) hash.update(buf);

        await new Promise<void>((resolve, reject) => {
          writeStream!.write(buf, (err) => {
            if (err) reject(err);
            else resolve();
          });
        });

        received += buf.byteLength;
        speedWindowBytes += buf.byteLength;

        const now = Date.now();
        const elapsed = now - speedWindowStart;
        if (elapsed >= 500) {
          lastSpeedBps = Math.round((speedWindowBytes / elapsed) * 1000);
          speedWindowBytes = 0;
          speedWindowStart = now;
        }

        if (now - lastEmitTime >= PROGRESS_THROTTLE_MS) {
          lastEmitTime = now;
          const percent = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : 0;
          safeSendProgress(win, { received, total, percent, speedBps: lastSpeedBps });
        }
      }

      await new Promise<void>((resolve, reject) => {
        writeStream!.end((err?: Error | null) => {
          if (err) reject(err);
          else resolve();
        });
      });
      writeStream = null;

      // 校验文件大小（当远端提供了有效 size 且与实际写入不一致时拒绝安装）
      if (req.size && req.size > 0 && received !== req.size) {
        try {
          await fs.promises.unlink(partPath);
        } catch {}
        return {
          ok: false,
          error: `安装包大小校验失败（期望 ${req.size} 字节，实际 ${received} 字节），请重新下载。`,
        };
      }

      // 校验 SHA-256（GitHub Release asset 提供 digest 时自动启用）
      if (hash && req.sha256) {
        const actualSha256 = hash.digest('hex').toLowerCase();
        if (actualSha256 !== req.sha256.toLowerCase()) {
          try {
            await fs.promises.unlink(partPath);
          } catch {}
          return {
            ok: false,
            error: '安装包 SHA-256 校验未通过，文件可能损坏，请重新下载。',
          };
        }
      }

      try {
        await fs.promises.unlink(finalPath);
      } catch {}
      await fs.promises.rename(partPath, finalPath);

      safeSendProgress(win, { received, total: total || received, percent: 100, speedBps: lastSpeedBps });

      const isCustomInstaller = Boolean(req.isCustomInstaller);
      lastDownloadedUpdate = { filePath: finalPath, isCustomInstaller };

      return {
        ok: true,
        filePath: finalPath,
        isCustomInstaller,
      };
    } catch (err: any) {
      if (writeStream) {
        try {
          writeStream.destroy();
        } catch {}
        writeStream = null;
      }
      try {
        await fs.promises.unlink(partPath);
      } catch {}

      if (controller.signal.aborted || err?.name === 'AbortError') {
        return { ok: false, cancelled: true, error: '已取消下载。' };
      }
      return {
        ok: false,
        error: `下载过程中发生错误：${err?.message || '网络中断'}`,
      };
    } finally {
      if (activeDownloadController === controller) {
        activeDownloadController = null;
      }
    }
  });

  ipcMain.handle('update:cancelDownload', () => {
    if (activeDownloadController) {
      activeDownloadController.abort();
      activeDownloadController = null;
      return true;
    }
    return false;
  });

  ipcMain.handle('update:install', async (_event, targetPath?: string) => {
    const tempDir = path.resolve(getUpdatesTempDir());
    let resolvedPath = lastDownloadedUpdate?.filePath || '';
    let isCustomInstaller = lastDownloadedUpdate?.isCustomInstaller ?? false;

    if (targetPath && typeof targetPath === 'string') {
      const candidate = path.resolve(targetPath);
      if (candidate.toLowerCase().startsWith(tempDir.toLowerCase() + path.sep)) {
        resolvedPath = candidate;
        isCustomInstaller = path.basename(candidate).toLowerCase().includes('installer');
      }
    }

    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      return { ok: false, error: '未找到已下载的安装包，请重新下载。' };
    }

    try {
      const args = isCustomInstaller ? ['--auto'] : [];
      const child = spawn(resolvedPath, args, {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();

      setForceClosing(true);
      setTimeout(() => {
        app.quit();
      }, 350);

      return { ok: true };
    } catch (err: any) {
      return {
        ok: false,
        error: `启动安装程序失败：${err?.message || '未知错误'}`,
      };
    }
  });

  ipcMain.handle('update:openReleasePage', async (_event, url?: string) => {
    const targetUrl = url && isTrustedReleasePageUrl(url) ? url : GITHUB_RELEASES_PAGE_URL;
    try {
      await shell.openExternal(targetUrl);
      return true;
    } catch {
      return false;
    }
  });
}
