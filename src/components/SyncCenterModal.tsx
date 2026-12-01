/**
 * @file src/components/SyncCenterModal.tsx
 * @description 图形化 Git 版本控制与 WebDAV 私人云增量同步中心弹窗
 * @module 模态弹窗模块
 */
import React, { useState, useEffect, useCallback } from 'react';
import { GitBranch, Cloud, RefreshCw, Upload, Download, Check, FolderGit2 } from 'lucide-react';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';
import type { GitStatusResult } from '../types/electron';

interface SyncCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  folderPath: string | null;
  onRefreshWorkspace?: () => void;
}

interface WebDavConfig {
  url: string;
  username: string;
  password: string;
  remoteDir: string;
}

const WEBDAV_STORAGE_KEY = 'markforge-webdav-config-v1';

function loadWebDavConfig(): WebDavConfig {
  try {
    const raw = localStorage.getItem(WEBDAV_STORAGE_KEY);
    if (!raw) return { url: 'https://dav.jianguoyun.com/dav/', username: '', password: '', remoteDir: 'MarkForge' };
    return { url: 'https://dav.jianguoyun.com/dav/', username: '', password: '', remoteDir: 'MarkForge', ...JSON.parse(raw) };
  } catch {
    return { url: 'https://dav.jianguoyun.com/dav/', username: '', password: '', remoteDir: 'MarkForge' };
  }
}

export const SyncCenterModal: React.FC<SyncCenterModalProps> = ({
  isOpen,
  onClose,
  folderPath,
  onRefreshWorkspace,
}) => {
  const [tab, setTab] = useState<'git' | 'webdav'>('git');

  // Git 版本控制状态
  const [gitInfo, setGitInfo] = useState<GitStatusResult | null>(null);
  const [gitBusy, setGitBusy] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [diffText, setDiffText] = useState('');
  const [selectedDiffFile, setSelectedDiffFile] = useState<string | null>(null);
  const [gitLog, setGitLog] = useState<string | null>(null);

  // WebDAV 同步配置与状态
  const [davCfg, setDavCfg] = useState<WebDavConfig>(loadWebDavConfig);
  const [davBusy, setDavBusy] = useState(false);
  const [davMsg, setDavMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(WEBDAV_STORAGE_KEY, JSON.stringify(davCfg));
    } catch {}
  }, [davCfg]);

  const refreshGit = useCallback(async () => {
    if (!folderPath || !window.electronAPI?.gitStatus) return;
    setGitBusy(true);
    try {
      const res = await window.electronAPI.gitStatus(folderPath);
      setGitInfo(res);
    } finally {
      setGitBusy(false);
    }
  }, [folderPath]);

  useEffect(() => {
    if (isOpen && tab === 'git' && folderPath) {
      refreshGit();
    }
  }, [isOpen, tab, folderPath, refreshGit]);

  const handleInitRepo = async () => {
    if (!folderPath || !window.electronAPI?.gitInit) return;
    setGitBusy(true);
    const res = await window.electronAPI.gitInit(folderPath);
    setGitLog(res.ok ? '已成功初始化 Git 仓库！' : res.stderr);
    await refreshGit();
  };

  const handleViewDiff = async (filePath: string) => {
    if (!folderPath || !window.electronAPI?.gitDiff) return;
    setSelectedDiffFile(filePath);
    const res = await window.electronAPI.gitDiff(folderPath, filePath);
    setDiffText(res.stdout || res.stderr || '（新建未追踪文件或暂无文本差异）');
  };

  const handleCommit = async () => {
    if (!folderPath || !window.electronAPI?.gitCommit) return;
    setGitBusy(true);
    const res = await window.electronAPI.gitCommit(folderPath, commitMsg || 'docs: update notes via MarkForge');
    setGitLog(res.ok ? res.stdout || '提交成功！' : res.stderr);
    if (res.ok) {
      setCommitMsg('');
      setDiffText('');
      setSelectedDiffFile(null);
    }
    await refreshGit();
  };

  const handlePull = async () => {
    if (!folderPath || !window.electronAPI?.gitPull) return;
    setGitBusy(true);
    const res = await window.electronAPI.gitPull(folderPath);
    setGitLog(res.ok ? res.stdout || 'Pull 完成' : res.stderr);
    if (res.ok) onRefreshWorkspace?.();
    await refreshGit();
  };

  const handlePush = async () => {
    if (!folderPath || !window.electronAPI?.gitPush) return;
    setGitBusy(true);
    const res = await window.electronAPI.gitPush(folderPath);
    setGitLog(res.ok ? res.stdout || 'Push 完成' : res.stderr);
    await refreshGit();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Git 与 WebDAV 同步中心" maxWidthClass="max-w-3xl" className="max-h-[85vh] rounded-xl">
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400">
            {tab === 'git' ? <GitBranch className="w-4 h-4" /> : <Cloud className="w-4 h-4" />}
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-heading)]">多端版本控制与同步中心</h2>
            <p className="text-[11px] text-[var(--text-muted)]">支持本地 Git 版本管理及坚果云 / NAS WebDAV 自主同步</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('git')}
              className={`px-3 py-1 rounded-md cursor-pointer ${
                tab === 'git' ? 'bg-sky-500 text-white font-medium' : 'text-[var(--text-muted)]'
              }`}
            >
              Git 版本控制
            </button>
            <button
              type="button"
              onClick={() => setTab('webdav')}
              className={`px-3 py-1 rounded-md cursor-pointer ${
                tab === 'webdav' ? 'bg-sky-500 text-white font-medium' : 'text-[var(--text-muted)]'
              }`}
            >
              WebDAV 云同步
            </button>
          </div>
          <CloseButton onClick={onClose} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 text-xs">
        {!folderPath ? (
          <div className="py-16 text-center text-[var(--text-muted)]">请先打开一个本地知识库文件夹，即可使用 Git 或 WebDAV 同步。</div>
        ) : tab === 'git' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-[var(--text-muted)] truncate max-w-[360px]">{folderPath}</span>
                {gitInfo?.isRepo && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono text-[11px]">
                    {gitInfo.branch}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={gitBusy}
                  onClick={refreshGit}
                  className="px-2.5 py-1 rounded bg-[var(--bg-hover)] text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${gitBusy ? 'animate-spin' : ''}`} />
                  <span>刷新</span>
                </button>
                {gitInfo?.isRepo && gitInfo.hasRemote && (
                  <>
                    <button
                      type="button"
                      disabled={gitBusy}
                      onClick={handlePull}
                      className="px-2.5 py-1 rounded bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Pull</span>
                    </button>
                    <button
                      type="button"
                      disabled={gitBusy}
                      onClick={handlePush}
                      className="px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Push</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {gitInfo && !gitInfo.gitAvailable && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400">
                {gitInfo.error || '本机未检测到 git 命令行，请先安装 Git。'}
              </div>
            )}

            {gitInfo?.gitAvailable && !gitInfo.isRepo && (
              <div className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-center space-y-3">
                <FolderGit2 className="w-8 h-8 mx-auto text-sky-400" />
                <p className="text-[var(--text-muted)]">当前知识库文件夹尚未初始化为 Git 仓库</p>
                <button
                  type="button"
                  onClick={handleInitRepo}
                  className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium cursor-pointer"
                >
                  一键初始化 Git 仓库 (git init)
                </button>
              </div>
            )}

            {gitInfo?.isRepo && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3 space-y-1.5 max-h-56 overflow-y-auto">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      工作区变更文件 ({gitInfo.files.length})
                    </div>
                    {gitInfo.files.length === 0 ? (
                      <div className="py-6 text-center text-emerald-400 flex items-center justify-center gap-1">
                        <Check className="w-4 h-4" /> 工作区干净，暂无待提交变更
                      </div>
                    ) : (
                      gitInfo.files.map((f) => (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => handleViewDiff(f.path)}
                          className={`w-full text-left px-2 py-1 rounded flex items-center justify-between cursor-pointer ${
                            selectedDiffFile === f.path ? 'bg-sky-500/15 text-sky-400' : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="truncate">{f.path}</span>
                          <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 shrink-0 ml-2">
                            {f.code}
                          </span>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 max-h-56 overflow-y-auto">
                    <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      差异预览 {selectedDiffFile ? `· ${selectedDiffFile}` : ''}
                    </div>
                    <pre className="text-[11px] font-mono text-[var(--text-primary)] whitespace-pre-wrap break-all">
                      {diffText || '点击左侧变更文件查看 git diff 详情'}
                    </pre>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={commitMsg}
                    onChange={(e) => setCommitMsg(e.target.value)}
                    placeholder="输入本次提交说明（如：docs: 补充系统架构笔记）..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-sky-500 outline-none"
                  />
                  <button
                    type="button"
                    disabled={gitBusy || gitInfo.files.length === 0}
                    onClick={handleCommit}
                    className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-600 disabled:opacity-40 text-white font-semibold cursor-pointer"
                  >
                    暂存并提交
                  </button>
                </div>
              </>
            )}

            {gitLog && (
              <pre className="p-3 rounded-lg bg-[var(--bg-sidebar)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-muted)] whitespace-pre-wrap">
                {gitLog}
              </pre>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">WebDAV 服务地址</label>
                <input
                  type="text"
                  value={davCfg.url}
                  onChange={e => setDavCfg(p => ({ ...p, url: e.target.value }))}
                  placeholder="https://dav.jianguoyun.com/dav/"
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">远端同步子目录</label>
                <input
                  type="text"
                  value={davCfg.remoteDir}
                  onChange={e => setDavCfg(p => ({ ...p, remoteDir: e.target.value }))}
                  placeholder="MarkForge"
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">账号 / 用户名</label>
                <input
                  type="text"
                  value={davCfg.username}
                  onChange={e => setDavCfg(p => ({ ...p, username: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">应用专用密码</label>
                <input
                  type="password"
                  value={davCfg.password}
                  onChange={e => setDavCfg(p => ({ ...p, password: e.target.value }))}
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={davBusy || !davCfg.url}
                onClick={async () => {
                  if (!window.electronAPI?.webdavTest) return;
                  setDavBusy(true);
                  const res = await window.electronAPI.webdavTest(davCfg);
                  setDavMsg({ ok: res.ok, text: res.message });
                  setDavBusy(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium cursor-pointer"
              >
                测试连接
              </button>
              <button
                type="button"
                disabled={davBusy || !davCfg.url}
                onClick={async () => {
                  if (!window.electronAPI?.webdavPushWorkspace) return;
                  setDavBusy(true);
                  const res = await window.electronAPI.webdavPushWorkspace(folderPath, davCfg);
                  setDavMsg({ ok: res.ok, text: res.message });
                  setDavBusy(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>上传工作区至云端</span>
              </button>
              <button
                type="button"
                disabled={davBusy || !davCfg.url}
                onClick={async () => {
                  if (!window.electronAPI?.webdavPullWorkspace) return;
                  setDavBusy(true);
                  const res = await window.electronAPI.webdavPullWorkspace(folderPath, davCfg);
                  setDavMsg({ ok: res.ok, text: res.message });
                  if (res.ok) onRefreshWorkspace?.();
                  setDavBusy(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>从云端拉取到本地</span>
              </button>
            </div>

            {davMsg && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  davMsg.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                {davMsg.text}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
