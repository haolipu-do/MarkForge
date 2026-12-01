/**
 * @file src/components/sidebar/BacklinksPanel.tsx
 * @description 侧边栏双链（WikiLink）面板：展示当前文档的反向引用、出链跳转与缺失笔记一键创建，提供知识图谱入口
 * @module 侧边栏导航模块
 */
import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { Link2, ArrowLeft, ArrowRight, Plus, Network, RefreshCw } from 'lucide-react';
import type { ScannedWikiEdge, ScannedWikiNode } from '../../types/electron';
import { extractWikiLinks, resolveWikiTarget } from '../../utils/wikiLinks';

interface BacklinksPanelProps {
  folderPath: string | null;
  activeFilePath?: string;
  markdownContent: string;
  isActive: boolean;
  onOpenNote: (filePath: string) => void;
  onCreateWikiNote: (targetName: string) => Promise<void> | void;
  onOpenGraph: () => void;
}

export const BacklinksPanel: React.FC<BacklinksPanelProps> = ({
  folderPath,
  activeFilePath,
  markdownContent,
  isActive,
  onOpenNote,
  onCreateWikiNote,
  onOpenGraph,
}) => {
  const [nodes, setNodes] = useState<ScannedWikiNode[]>([]);
  const [edges, setEdges] = useState<ScannedWikiEdge[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const scanLinks = useCallback(async () => {
    if (!folderPath || !window.electronAPI?.scanWorkspaceLinks) return;
    setIsLoading(true);
    try {
      const res = await window.electronAPI.scanWorkspaceLinks(folderPath);
      setNodes(res.nodes || []);
      setEdges(res.edges || []);
    } finally {
      setIsLoading(false);
    }
  }, [folderPath]);

  useEffect(() => {
    if (isActive && folderPath) {
      scanLinks();
    }
  }, [isActive, folderPath, scanLinks]);

  const outgoingLinks = useMemo(() => {
    const rawLinks = extractWikiLinks(markdownContent);
    const seen = new Set<string>();
    return rawLinks
      .filter(l => {
        const key = l.target.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(l => ({
        ...l,
        resolved: resolveWikiTarget(l.target, nodes),
      }));
  }, [markdownContent, nodes]);

  const backlinks = useMemo(() => {
    if (!activeFilePath) return [];
    const activeNorm = activeFilePath.toLowerCase();
    return edges.filter(
      e => e.resolvedPath && e.resolvedPath.toLowerCase() === activeNorm && e.sourcePath.toLowerCase() !== activeNorm
    );
  }, [edges, activeFilePath]);

  if (!folderPath) {
    return (
      <div className="py-8 px-3 text-center space-y-2 text-xs text-[var(--text-muted)]">
        <Link2 className="w-8 h-8 mx-auto opacity-50" />
        <p>请先打开一个本地工作区文件夹，即可使用 `[[笔记名]]` 双向链接与知识图谱。</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
          双链关系
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={scanLinks}
            title="重新扫描工作区双链"
            className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-sky-400 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onOpenGraph}
            title="打开工作区知识关系图谱"
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 text-[11px] font-medium cursor-pointer"
          >
            <Network className="w-3 h-3" />
            <span>图谱</span>
          </button>
        </div>
      </div>

      {/* Backlinks */}
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--text-heading)]">
          <ArrowLeft className="w-3 h-3 text-emerald-400" />
          <span>反向链接 ({backlinks.length})</span>
        </div>
        {backlinks.length === 0 ? (
          <div className="px-2 py-2 text-[11px] text-[var(--text-muted)]">暂无其他笔记引用当前文档</div>
        ) : (
          backlinks.map((edge, idx) => (
            <div
              key={`${edge.sourcePath}-${edge.line}-${idx}`}
              onClick={() => onOpenNote(edge.sourcePath)}
              className="p-2 rounded-lg bg-[var(--bg-card)]/60 hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] cursor-pointer space-y-0.5"
              title="点击打开引用该文档的笔记"
            >
              <div className="flex items-center justify-between text-xs font-medium text-sky-400">
                <span className="truncate">{edge.sourceRelPath}</span>
                <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0 ml-1">L{edge.line}</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">{edge.snippet}</div>
            </div>
          ))
        )}
      </div>

      {/* Outgoing Links */}
      <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--text-heading)]">
          <ArrowRight className="w-3 h-3 text-sky-400" />
          <span>文档出链 ({outgoingLinks.length})</span>
        </div>
        {outgoingLinks.length === 0 ? (
          <div className="px-2 py-2 text-[11px] text-[var(--text-muted)]">
            在正文中输入 <code className="text-sky-400">[[</code> 可自动补全工作区笔记
          </div>
        ) : (
          outgoingLinks.map((link, idx) => (
            <div
              key={`${link.target}-${idx}`}
              className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-xs"
            >
              {link.resolved ? (
                <button
                  type="button"
                  onClick={() => onOpenNote(link.resolved!.path)}
                  className="flex items-center gap-1.5 truncate text-left text-[var(--text-primary)] hover:text-sky-400 cursor-pointer flex-1 min-w-0"
                >
                  <Link2 className="w-3 h-3 text-sky-400 shrink-0" />
                  <span className="truncate">{link.target}</span>
                </button>
              ) : (
                <>
                  <span className="truncate text-[var(--text-muted)] italic">[[{link.target}]]</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await onCreateWikiNote(link.target);
                      scanLinks();
                    }}
                    className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 text-[10px] shrink-0 cursor-pointer"
                    title="新建此双链笔记"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>新建</span>
                  </button>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
