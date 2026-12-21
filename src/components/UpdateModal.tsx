/**
 * @file src/components/UpdateModal.tsx
 * @description 应用内检查更新模态框，展示 GitHub Releases 版本检测状态、更新说明、下载进度条及重启安装引导
 * @module 模态弹窗模块
 */
import React from 'react';
import {
  RefreshCw,
  CheckCircle2,
  DownloadCloud,
  AlertCircle,
  ExternalLink,
  FolderOpen,
  Rocket,
  Sparkles,
  Calendar,
  HardDrive,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { CURRENT_APP_VERSION } from '../data/changelog';
import type { UpdateCheckResult, UpdateDownloadProgress } from '../types/electron';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error';

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: UpdateStatus;
  result: UpdateCheckResult | null;
  progress: UpdateDownloadProgress | null;
  downloadedFilePath: string | null;
  errorMessage: string | null;
  hasDirtyTabs: boolean;
  onCheckAgain: () => void;
  onStartDownload: () => void;
  onCancelDownload: () => void;
  onInstallNow: () => void;
  onOpenFolder: () => void;
  onOpenReleasePage: () => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '未知大小';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatSpeed(bps?: number): string {
  if (!bps || bps <= 0) return '计算中...';
  const mbps = bps / (1024 * 1024);
  if (mbps >= 1) return `${mbps.toFixed(2)} MB/s`;
  return `${Math.max(1, Math.round(bps / 1024))} KB/s`;
}

function formatDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

/**
 * 以纯 React 节点安全渲染 GitHub Release Markdown 说明（零 HTML 注入风险）
 */
const ReleaseNotesBody: React.FC<{ notes: string }> = ({ notes }) => {
  const lines = notes
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return <p className="text-[11.5px] text-[var(--text-muted)]">该版本未填写更新说明。</p>;
  }

  return (
    <div className="space-y-1.5 text-[11.5px] leading-relaxed">
      {lines.map((line, idx) => {
        if (/^#{1,6}\s+/.test(line)) {
          return (
            <div key={idx} className="font-semibold text-[var(--text-heading)] pt-1.5 first:pt-0">
              {line.replace(/^#{1,6}\s+/, '')}
            </div>
          );
        }
        if (/^[-*+]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 text-[var(--text-primary)]">
              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 mt-1.5 shrink-0" />
              <span>{line.replace(/^[-*+]\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1')}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="text-[var(--text-muted)]">
            {line.replace(/\*\*(.*?)\*\*/g, '$1')}
          </p>
        );
      })}
    </div>
  );
};

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  onClose,
  status,
  result,
  progress,
  downloadedFilePath,
  errorMessage,
  hasDirtyTabs,
  onCheckAgain,
  onStartDownload,
  onCancelDownload,
  onInstallNow,
  onOpenFolder,
  onOpenReleasePage,
}) => {
  const currentVer = result?.currentVersion ? `v${result.currentVersion}` : CURRENT_APP_VERSION;
  const latestVer = result?.latestVersion ? `v${result.latestVersion}` : '';
  const asset = result?.asset || null;
  const pct = progress?.percent ?? 0;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="检查更新" maxWidthClass="max-w-lg">
      {/* 顶部标题横幅 */}
      <div className="relative bg-gradient-to-br from-sky-500/20 via-sky-600/10 to-transparent px-6 py-4 border-b border-[var(--border-subtle)]">
        <CloseButton onClick={onClose} className="absolute top-3.5 right-4" />
        <div className="flex items-center gap-3 pr-8">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-sky-400 flex items-center justify-center text-white shadow-md shadow-sky-500/20 shrink-0">
            {status === 'checking' ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : status === 'up-to-date' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : status === 'ready' ? (
              <Rocket className="w-5 h-5" />
            ) : status === 'error' ? (
              <AlertCircle className="w-5 h-5" />
            ) : (
              <DownloadCloud className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--text-heading)] flex items-center gap-2">
              <span>检查软件更新</span>
              <span className="text-[10.5px] font-mono font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-500 dark:text-sky-400 border border-sky-500/30">
                当前 {currentVer}
              </span>
            </h2>
            <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
              更新源：GitHub Releases (haolipu-do/MarkForge)
            </p>
          </div>
        </div>
      </div>

      {/* 主体状态区 */}
      <div className="p-6 space-y-4 text-xs">
        {(status === 'idle' || status === 'checking') && (
          <div className="py-6 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-sky-500/10 border border-sky-500/25 flex items-center justify-center">
              <RefreshCw className="w-6 h-6 text-sky-500 dark:text-sky-400 animate-spin" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-heading)]">正在检查最新版本...</div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-1">
                正在连接 GitHub Releases 获取最新发布信息
              </div>
            </div>
          </div>
        )}

        {status === 'up-to-date' && (
          <div className="py-5 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 dark:text-emerald-400" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-heading)]">已是最新版本</div>
              <div className="text-[11.5px] text-[var(--text-muted)] mt-1">
                当前运行的 <span className="font-mono font-semibold text-[var(--text-primary)]">{currentVer}</span>
                {latestVer && latestVer !== currentVer ? `（远端最新 ${latestVer}）` : ''} 无需更新。
              </div>
              {result?.checkedAt && (
                <div className="text-[10.5px] text-[var(--text-muted)]/80 font-mono mt-1.5">
                  检查时间：{formatTime(result.checkedAt)}
                </div>
              )}
            </div>
          </div>
        )}

        {(status === 'available' || status === 'downloading' || status === 'ready') && result && (
          <>
            {/* 版本对比卡片 */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-sky-500/10 via-indigo-500/5 to-transparent border border-sky-500/25 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-sm font-bold">
                  <span className="text-[var(--text-muted)]">{currentVer}</span>
                  <ArrowRight className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                  <span className="text-emerald-500 dark:text-emerald-400">{latestVer}</span>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5" /> 发现新版本
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)] font-mono">
                {result.publishedAt && (
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-sky-500 dark:text-sky-400" />
                    发布于 {formatDate(result.publishedAt)}
                  </span>
                )}
                {asset && (
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3 h-3 text-sky-500 dark:text-sky-400" />
                    {asset.name} ({formatBytes(asset.size)})
                  </span>
                )}
              </div>
            </div>

            {/* 未检测到可用安装包提示 */}
            {!asset && status === 'available' && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-start gap-2 text-[11.5px]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  该 Release 暂未上传 Windows `.exe` 安装包，请点击下方「前往 Releases」手动查看。
                </span>
              </div>
            )}

            {/* 更新内容 */}
            {status === 'available' && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-editor)] p-3.5 max-h-48 overflow-y-auto space-y-2">
                <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  更新内容说明
                </div>
                <ReleaseNotesBody notes={result.releaseNotes || ''} />
              </div>
            )}

            {/* 下载进度条 */}
            {status === 'downloading' && (
              <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-editor)] space-y-2.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-semibold text-[var(--text-heading)] flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 animate-spin" />
                    正在下载安装包...
                  </span>
                  <span className="font-mono font-bold text-sky-500 dark:text-sky-400">{pct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[var(--bg-hover)] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-150 ease-out"
                    style={{ width: `${Math.max(2, pct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                  <span>
                    {formatBytes(progress?.received)} / {formatBytes(progress?.total || asset?.size)}
                  </span>
                  <span>{formatSpeed(progress?.speedBps)}</span>
                </div>
              </div>
            )}

            {/* 下载完成待安装 */}
            {status === 'ready' && (
              <div className="space-y-2.5">
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold text-[12.5px]">新版本安装包已下载并校验完成</div>
                    <div className="text-[11px] text-[var(--text-primary)]/85 leading-relaxed">
                      点击「立即重启并安装」后将自动退出当前 MarkForge，并拉起
                      {asset?.isCustomInstaller ? '升级向导自动覆盖安装（保留所有笔记与配置）' : '安装程序进行升级'}。
                    </div>
                  </div>
                </div>
                {hasDirtyTabs && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center gap-2 text-[11px]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>检测到您有未保存的文档标签，建议先保存后再点击重启安装。</span>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {status === 'error' && (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-[12.5px]">更新操作未完成</div>
                <div className="text-[11.5px] leading-relaxed text-[var(--text-primary)]/90">
                  {errorMessage || result?.error || '发生未知错误，请稍后重试。'}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] px-1">
              提示：若处于国内网络环境，连接 GitHub API 或下载安装包可能不稳定，可尝试开启代理或直接前往网页手动下载。
            </p>
          </div>
        )}
      </div>

      {/* 底部操作栏 */}
      <div className="px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--status-bar-bg)] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenReleasePage}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>前往 Releases</span>
        </button>

        <div className="flex items-center gap-2">
          {status === 'up-to-date' && (
            <>
              <button
                type="button"
                onClick={onCheckAgain}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] font-medium text-xs transition-colors cursor-pointer"
              >
                重新检查
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium text-xs transition-colors shadow-sm cursor-pointer"
              >
                确定
              </button>
            </>
          )}

          {status === 'checking' && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] font-medium text-xs transition-colors cursor-pointer"
            >
              关闭
            </button>
          )}

          {status === 'available' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] font-medium text-xs transition-colors cursor-pointer"
              >
                稍后再说
              </button>
              {asset && (
                <button
                  type="button"
                  onClick={onStartDownload}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium text-xs transition-colors shadow-sm cursor-pointer"
                >
                  <DownloadCloud className="w-3.5 h-3.5" />
                  <span>立即下载更新</span>
                </button>
              )}
            </>
          )}

          {status === 'downloading' && (
            <>
              <button
                type="button"
                onClick={onCancelDownload}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-rose-500/15 hover:text-rose-500 text-[var(--text-primary)] font-medium text-xs transition-colors cursor-pointer"
              >
                取消下载
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium text-xs transition-colors shadow-sm cursor-pointer"
              >
                后台下载
              </button>
            </>
          )}

          {status === 'ready' && (
            <>
              {downloadedFilePath && (
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] font-medium text-xs transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>打开文件夹</span>
                </button>
              )}
              <button
                type="button"
                onClick={onInstallNow}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-medium text-xs transition-colors shadow-sm cursor-pointer"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>立即重启并安装</span>
              </button>
            </>
          )}

          {status === 'error' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-[var(--border-subtle)] text-[var(--text-primary)] font-medium text-xs transition-colors cursor-pointer"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={result?.hasUpdate && result.asset ? onStartDownload : onCheckAgain}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium text-xs transition-colors shadow-sm cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重试</span>
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
