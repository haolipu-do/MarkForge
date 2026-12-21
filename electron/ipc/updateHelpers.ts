/**
 * @file electron/ipc/updateHelpers.ts
 * @description GitHub Releases 更新检查与安装包资源筛选的纯函数工具（无 Electron 依赖，便于单元测试）
 * @module Electron IPC 通信层
 */

export const GITHUB_REPO_OWNER = 'haolipu-do';
export const GITHUB_REPO_NAME = 'MarkForge';
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
  content_type?: string;
  digest?: string | null;
}

export interface SelectedInstallerAsset {
  name: string;
  downloadUrl: string;
  size: number;
  sha256?: string;
  isCustomInstaller: boolean;
}

/**
 * 归一化版本号字符串（去除首尾空白与前缀 v/V）
 */
export function normalizeVersion(version: string): string {
  return String(version || '').trim().replace(/^v/i, '');
}

interface ParsedSemver {
  parts: [number, number, number];
  prerelease: string[];
}

function parseSemver(version: string): ParsedSemver {
  const clean = normalizeVersion(version);
  const [corePart, ...preParts] = clean.split('-');
  const rawNums = corePart.split('.').map((n) => {
    const parsed = parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  const parts: [number, number, number] = [rawNums[0] || 0, rawNums[1] || 0, rawNums[2] || 0];
  const preJoined = preParts.join('-').trim();
  const prerelease = preJoined ? preJoined.split('.').filter(Boolean) : [];
  return { parts, prerelease };
}

/**
 * 语义化版本号比较：a > b 返回 1，a < b 返回 -1，相等返回 0
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  for (let i = 0; i < 3; i++) {
    if (pa.parts[i] > pb.parts[i]) return 1;
    if (pa.parts[i] < pb.parts[i]) return -1;
  }

  // 无预发布标识（正式版）高于带预发布标识（如 1.0.10 > 1.0.10-beta.1）
  const aHasPre = pa.prerelease.length > 0;
  const bHasPre = pb.prerelease.length > 0;
  if (!aHasPre && bHasPre) return 1;
  if (aHasPre && !bHasPre) return -1;
  if (!aHasPre && !bHasPre) return 0;

  const maxLen = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < maxLen; i++) {
    const ai = pa.prerelease[i];
    const bi = pb.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    const aNum = /^\d+$/.test(ai);
    const bNum = /^\d+$/.test(bi);
    if (aNum && bNum) {
      const diff = Number(ai) - Number(bi);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    } else if (ai !== bi) {
      return ai > bi ? 1 : -1;
    }
  }

  return 0;
}

function extractSha256(digest?: string | null): string | undefined {
  if (!digest || typeof digest !== 'string') return undefined;
  const match = /^sha256:([a-fA-F0-9]{64})$/.exec(digest.trim());
  return match ? match[1].toLowerCase() : undefined;
}

/**
 * 从 GitHub Releases 的 assets 中优选 Windows 安装包：
 * 1. MarkForge-Installer*.exe（自定义安装器，支持 --auto）
 * 2. 其他 *installer*.exe（排除卸载器）
 * 3. *setup*.exe（NSIS 安装包）
 * 4. 其他非卸载器 .exe 文件
 */
export function selectInstallerAsset(assets: GitHubReleaseAsset[]): SelectedInstallerAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;

  const exeAssets = assets.filter((a) => {
    if (!a || typeof a.name !== 'string' || typeof a.browser_download_url !== 'string') return false;
    const lower = a.name.toLowerCase();
    return lower.endsWith('.exe') && !lower.includes('uninstall') && isTrustedDownloadUrl(a.browser_download_url);
  });

  if (exeAssets.length === 0) return null;

  const exactCustom = exeAssets.find((a) => a.name.toLowerCase().includes('markforge-installer'));
  if (exactCustom) {
    return {
      name: exactCustom.name,
      downloadUrl: exactCustom.browser_download_url,
      size: Number(exactCustom.size) || 0,
      sha256: extractSha256(exactCustom.digest),
      isCustomInstaller: true,
    };
  }

  const anyInstaller = exeAssets.find((a) => a.name.toLowerCase().includes('installer'));
  if (anyInstaller) {
    return {
      name: anyInstaller.name,
      downloadUrl: anyInstaller.browser_download_url,
      size: Number(anyInstaller.size) || 0,
      sha256: extractSha256(anyInstaller.digest),
      isCustomInstaller: true,
    };
  }

  const setupExe = exeAssets.find((a) => a.name.toLowerCase().includes('setup'));
  if (setupExe) {
    return {
      name: setupExe.name,
      downloadUrl: setupExe.browser_download_url,
      size: Number(setupExe.size) || 0,
      sha256: extractSha256(setupExe.digest),
      isCustomInstaller: false,
    };
  }

  const fallback = exeAssets[0];
  return {
    name: fallback.name,
    downloadUrl: fallback.browser_download_url,
    size: Number(fallback.size) || 0,
    sha256: extractSha256(fallback.digest),
    isCustomInstaller: false,
  };
}

/**
 * 清洗安装包文件名，避免路径穿越或 Windows 非法字符
 */
export function sanitizeAssetFileName(name: string): string {
  const base = String(name || '')
    .split(/[\\/]/)
    .pop()
    ?.replace(/[<>:"|?*\x00-\x1f]/g, '_')
    .trim();
  if (!base || !base.toLowerCase().endsWith('.exe')) {
    return 'MarkForge-Installer.exe';
  }
  return base;
}

/**
 * 仅允许 HTTPS 的 GitHub 官方下载域名
 */
export function isTrustedDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

/**
 * 校验待打开的 Release 页面链接是否属于当前仓库或官方 GitHub HTTPS 地址
 */
export function isTrustedReleasePageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'github.com';
  } catch {
    return false;
  }
}
