/**
 * @file src/components/sidebar/TagsPanel.tsx
 * @description 侧边栏标签与 Front Matter 属性面板：展示当前文档元数据/标签与整个工作区 #标签 聚合索引
 * @module 侧边栏导航模块
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Tag, RefreshCw, FileText } from 'lucide-react';
import { parseFrontMatter, extractTagsFromMarkdown } from '../../utils/tags';

interface WorkspaceTagGroup {
  tag: string;
  count: number;
  files: Array<{ path: string; name: string; relPath: string }>;
}

interface TagsPanelProps {
  folderPath: string | null;
  markdownContent: string;
  isActive: boolean;
  onOpenNote: (filePath: string) => void;
}

export const TagsPanel: React.FC<TagsPanelProps> = ({
  folderPath,
  markdownContent,
  isActive,
  onOpenNote,
}) => {
  const [groups, setGroups] = useState<WorkspaceTagGroup[]>([]);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const scanTags = useCallback(async () => {
    if (!folderPath || !window.electronAPI?.scanWorkspaceTags) return;
    setIsLoading(true);
    try {
      const res = await window.electronAPI.scanWorkspaceTags(folderPath);
      setGroups(res || []);
    } finally {
      setIsLoading(false);
    }
  }, [folderPath]);

  useEffect(() => {
    if (isActive && folderPath) {
      void scanTags();
    }
  }, [isActive, folderPath, scanTags]);

  const { meta } = useMemo(() => parseFrontMatter(markdownContent), [markdownContent]);
  const docTags = useMemo(() => extractTagsFromMarkdown(markdownContent), [markdownContent]);
  const metaEntries = useMemo(() => Object.entries(meta.raw), [meta.raw]);

  const selectedGroup = useMemo(
    () => (selectedTag ? groups.find(g => g.tag === selectedTag) || null : null),
    [groups, selectedTag]
  );

  return (
    <div className="space-y-3">
      {/* 当前文档 Front Matter 属性与标签 */}
      {(metaEntries.length > 0 || docTags.length > 0) && (
        <div className="p-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 space-y-2">
          <div className="text-[10px] font-semibold text-[var(--text-muted)] uppercase">当前文档属性</div>
          {metaEntries.length > 0 && (
            <div className="space-y-1">
              {metaEntries.map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-2 text-[11px]">
                  <span className="text-[var(--text-muted)] font-mono shrink-0">{k}</span>
                  <span className="text-[var(--text-primary)] truncate text-right">{v}</span>
                </div>
              ))}
            </div>
          )}
          {docTags.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {docTags.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(prev => (prev === tag ? null : tag))}
                  className="px-1.5 py-0.5 rounded-full text-[10px] bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 cursor-pointer"
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 工作区标签聚合 */}
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
          工作区标签 ({groups.length})
        </span>
        {folderPath && (
          <button
            type="button"
            onClick={() => void scanTags()}
            title="重新扫描工作区标签"
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-sky-400 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
        )}
      </div>

      {!folderPath ? (
        <div className="py-6 px-3 text-center text-xs text-[var(--text-muted)] space-y-2">
          <Tag className="w-7 h-7 mx-auto opacity-50" />
          <p>打开工作区文件夹后可跨文件聚合 YAML tags 与正文 #标签。</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="px-2 py-4 text-[11px] text-[var(--text-muted)] text-center">
          工作区暂无标签（可在正文写 <code className="text-sky-400">#标签</code> 或 Front Matter 添加 <code className="text-sky-400">tags</code>）
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {groups.map((g) => {
              const active = selectedTag === g.tag;
              return (
                <button
                  key={g.tag}
                  type="button"
                  onClick={() => setSelectedTag(active ? null : g.tag)}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border-sky-500/45 font-semibold'
                      : 'bg-[var(--bg-card)]/60 text-[var(--text-primary)] border-[var(--border-subtle)] hover:border-sky-500/35'
                  }`}
                >
                  <span>#{g.tag}</span>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">{g.count}</span>
                </button>
              );
            })}
          </div>

          {selectedGroup && (
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
              <div className="text-[10px] font-semibold text-[var(--text-muted)] px-1">
                包含 #{selectedGroup.tag} 的笔记 ({selectedGroup.files.length})
              </div>
              {selectedGroup.files.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => onOpenNote(f.path)}
                  className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-left text-xs text-[var(--text-primary)] cursor-pointer"
                  title={f.relPath}
                >
                  <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">{f.relPath}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
