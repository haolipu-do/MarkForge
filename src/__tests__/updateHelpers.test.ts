/**
 * @file src/__tests__/updateHelpers.test.ts
 * @description GitHub Releases 更新检查工具函数单元测试（语义版本比较、安装包筛选、域名校验与文件名清洗）
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  isTrustedDownloadUrl,
  isTrustedReleasePageUrl,
  normalizeVersion,
  sanitizeAssetFileName,
  selectInstallerAsset,
} from '../../electron/ipc/updateHelpers';

describe('updateHelpers', () => {
  it('normalizes version tags cleanly', () => {
    expect(normalizeVersion('v1.0.9')).toBe('1.0.9');
    expect(normalizeVersion(' V2.3.4 ')).toBe('2.3.4');
    expect(normalizeVersion('1.0.10')).toBe('1.0.10');
  });

  it('compares semantic versions accurately including multi-digit and prerelease tags', () => {
    expect(compareVersions('v1.0.10', '1.0.9')).toBe(1);
    expect(compareVersions('1.0.9', 'v1.0.10')).toBe(-1);
    expect(compareVersions('v1.0.9', '1.0.9')).toBe(0);
    expect(compareVersions('2.0.0', '1.99.99')).toBe(1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.0.10', '1.0.10-beta.1')).toBe(1);
    expect(compareVersions('1.0.10-beta.2', '1.0.10-beta.1')).toBe(1);
  });

  it('prefers MarkForge-Installer.exe over NSIS setup and skips uninstallers', () => {
    const selected = selectInstallerAsset([
      {
        name: 'Uninstall MarkForge.exe',
        browser_download_url: 'https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/Uninstall.exe',
        size: 1000,
      },
      {
        name: 'MarkForge-Setup-1.0.10.exe',
        browser_download_url: 'https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/MarkForge-Setup-1.0.10.exe',
        size: 79000000,
      },
      {
        name: 'MarkForge-Installer.exe',
        browser_download_url: 'https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/MarkForge-Installer.exe',
        size: 111000000,
        digest: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      },
      {
        name: 'latest.yml',
        browser_download_url: 'https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/latest.yml',
        size: 350,
      },
    ]);

    expect(selected).toEqual({
      name: 'MarkForge-Installer.exe',
      downloadUrl: 'https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/MarkForge-Installer.exe',
      size: 111000000,
      sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      isCustomInstaller: true,
    });
  });

  it('falls back to NSIS Setup exe when custom installer is absent', () => {
    const selected = selectInstallerAsset([
      {
        name: 'MarkForge-Setup-1.0.10.exe',
        browser_download_url: 'https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/MarkForge-Setup-1.0.10.exe',
        size: 79000000,
      },
    ]);

    expect(selected?.name).toBe('MarkForge-Setup-1.0.10.exe');
    expect(selected?.isCustomInstaller).toBe(false);
    expect(selected?.sha256).toBeUndefined();
  });

  it('rejects untrusted download URLs and sanitizes file names', () => {
    expect(isTrustedDownloadUrl('https://github.com/haolipu-do/MarkForge/releases/download/v1.0.10/MarkForge-Installer.exe')).toBe(true);
    expect(isTrustedDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/123')).toBe(true);
    expect(isTrustedDownloadUrl('http://github.com/a/b.exe')).toBe(false);
    expect(isTrustedDownloadUrl('https://evil.example.com/MarkForge-Installer.exe')).toBe(false);
    expect(isTrustedReleasePageUrl('https://github.com/haolipu-do/MarkForge/releases/tag/v1.0.10')).toBe(true);
    expect(isTrustedReleasePageUrl('https://evil.example.com/')).toBe(false);

    expect(sanitizeAssetFileName('../../evil:name?.exe')).toBe('evil_name_.exe');
    expect(sanitizeAssetFileName('not-an-exe.zip')).toBe('MarkForge-Installer.exe');
  });
});
