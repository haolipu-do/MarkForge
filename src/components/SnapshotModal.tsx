/**
 * @file src/components/SnapshotModal.tsx
 * @description 本地无感历史快照弹窗：查看当前文档最多 20 份本地时间轴快照并支持一键恢复
 * @module 模态弹窗模块
 */
import React, { useEffect, useState } from 'react';
import { History, RotateCcw } from 'lucide-react';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';

interface SnapshotEntry {
  id: string;
  createdAt: number;
  chars: number;
  hash: string;
}

interface SnapshotModalProps {
  isOpen: boolean;
  onClose: () => void;
  filePath?: string;
  fileName: string;
  onRestoreContent: (content: string) => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const SnapshotModal: React.FC<SnapshotModalProps> = ({
  isOpen,
  onClose,
  filePath,
  fileName,
  onRestoreContent,
}) => {
  const [entries, setEntries] = useState<SnapshotEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !filePath || !window.electronAPI?.listSnapshots) {
      setEntries([]);
      setSelectedId(null);
      setPreviewText(null);
      return;
    }
    setLoading(true);
    window.electronAPI
      .listSnapshots(filePath)
      .then((list) => {
        setEntries(list || []);
        if (list && list.length > 0) {
          setSelectedId(list[0].id);
        } else {
          setSelectedId(null);
          setPreviewText(null);
        }
      })
      .finally(() => setLoading(false));
  }, [isOpen, filePath]);

  useEffect(() => {
    if (!isOpen || !filePath || !selectedId || !window.electronAPI?.readSnapshot) return;
    setPreviewText(null);
    window.electronAPI
      .readSnapshot(filePath, selectedId)
      .then((text) => setPreviewText(text ?? null))
      .catch(() => setPreviewText(null));
  }, [isOpen, filePath, selectedId]);

  const handleRestore = () => {
    if (!selectedId || previewText === null) return;
    onRestoreContent(previewText);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="本地历史快照" maxWidthClass="max-w-3xl" className="rounded-xl">
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-heading)]">本地历史快照 · {fileName}</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              每次保存时自动去重留存本地快照（每文件最多保留 20 份），无需 Git 也能安全回滚
            </p>
          </div>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      {!filePath ? (
        <div className="p-10 text-center text-xs text-[var(--text-muted)]">
          当前为未保存草稿，请先保存至本地磁盘后再使用历史快照功能。
        </div>
      ) : loading ? (
        <div className="p-10 text-center text-xs text-[var(--text-muted)]">正在加载快照列表...</div>
      ) : entries.length === 0 ? (
        <div className="p-10 text-center text-xs text-[var(--text-muted)]">
          暂无历史快照，后续保存文档时将自动生成时间轴记录。
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[230px_1fr] h-[400px]">
          <div className="border-r border-[var(--border-subtle)] overflow-y-auto p-2 space-y-1 bg-[var(--bg-sidebar)]">
            {entries.map((entry, idx) => {
              const active = entry.id === selectedId;
              const prev = entries[idx + 1];
              const delta = prev ? entry.chars - prev.chars : 0;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/35'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-transparent'
                  }`}
                >
                  <div className="text-[11px] font-mono font-semibold">{formatTime(entry.createdAt)}</div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5 flex items-center justify-between">
                    <span>{entry.chars} 字符</span>
                    {prev && delta !== 0 && (
                      <span className={delta > 0 ? 'text-emerald-500' : 'text-rose-500'}>
                        {delta > 0 ? `+${delta}` : delta}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col p-4 gap-3 min-h-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)]">快照内容预览</span>
              <button
                type="button"
                disabled={previewText === null}
                onClick={handleRestore}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none text-white text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>恢复到此版本</span>
              </button>
            </div>
            <div className="flex-1 min-h-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-y-auto p-3">
              <pre className="text-[11px] font-mono text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                {previewText === null ? '加载快照内容...' : previewText || '（空文档）'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
