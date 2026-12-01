/**
 * @file src/components/KnowledgeGraphModal.tsx
 * @description 工作区双链知识关系图谱可视化弹窗，支持节点悬停邻接高亮与点击跳转笔记
 * @module 模态弹窗模块
 */
import React, { useEffect, useState, useMemo } from 'react';
import { Network, RefreshCw } from 'lucide-react';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';
import type { ScannedWikiEdge, ScannedWikiNode } from '../types/electron';

interface KnowledgeGraphModalProps {
  isOpen: boolean;
  onClose: () => void;
  folderPath: string | null;
  activeFilePath?: string;
  onSelectNote: (filePath: string) => void;
}

interface PositionedNode extends ScannedWikiNode {
  x: number;
  y: number;
  degree: number;
}

export const KnowledgeGraphModal: React.FC<KnowledgeGraphModalProps> = ({
  isOpen,
  onClose,
  folderPath,
  activeFilePath,
  onSelectNote,
}) => {
  const [nodes, setNodes] = useState<ScannedWikiNode[]>([]);
  const [edges, setEdges] = useState<ScannedWikiEdge[]>([]);
  const [hoveredPath, setHoveredPath] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadGraph = async () => {
    if (!folderPath || !window.electronAPI?.scanWorkspaceLinks) return;
    setIsLoading(true);
    try {
      const res = await window.electronAPI.scanWorkspaceLinks(folderPath);
      setNodes(res.nodes || []);
      setEdges(res.edges || []);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && folderPath) {
      loadGraph();
    }
  }, [isOpen, folderPath]);

  const { positionedNodes, validEdges } = useMemo(() => {
    const W = 820;
    const H = 500;
    const cx = W / 2;
    const cy = H / 2;

    const valid = edges.filter(e => Boolean(e.resolvedPath));
    const degMap = new Map<string, number>();
    valid.forEach(e => {
      degMap.set(e.sourcePath, (degMap.get(e.sourcePath) || 0) + 1);
      if (e.resolvedPath) degMap.set(e.resolvedPath, (degMap.get(e.resolvedPath) || 0) + 1);
    });

    const count = Math.max(1, nodes.length);
    const pos: PositionedNode[] = nodes.map((n, idx) => {
      const angle = (2 * Math.PI * idx) / count - Math.PI / 2;
      const deg = degMap.get(n.path) || 0;
      const ringFactor = deg > 0 ? 0.56 : 0.82;
      const rx = (W * 0.42) * ringFactor + ((idx % 3) - 1) * 18;
      const ry = (H * 0.40) * ringFactor + ((idx % 2) === 0 ? 12 : -12);
      return {
        ...n,
        x: count === 1 ? cx : cx + Math.cos(angle) * rx,
        y: count === 1 ? cy : cy + Math.sin(angle) * ry,
        degree: deg,
      };
    });

    return { positionedNodes: pos, validEdges: valid };
  }, [nodes, edges]);

  const nodeMap = useMemo(() => {
    const m = new Map<string, PositionedNode>();
    positionedNodes.forEach(n => m.set(n.path, n));
    return m;
  }, [positionedNodes]);

  const connectedToHovered = useMemo(() => {
    const set = new Set<string>();
    if (!hoveredPath) return set;
    set.add(hoveredPath);
    validEdges.forEach(e => {
      if (e.sourcePath === hoveredPath && e.resolvedPath) set.add(e.resolvedPath);
      if (e.resolvedPath === hoveredPath) set.add(e.sourcePath);
    });
    return set;
  }, [hoveredPath, validEdges]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="工作区知识关系图谱" maxWidthClass="max-w-4xl" className="rounded-xl">
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400">
            <Network className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-heading)]">工作区知识图谱 (Graph View)</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              共 {nodes.length} 篇笔记 · {validEdges.length} 条有效双链引用（点击任意节点打开对应文档）
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadGraph}
            className="px-2.5 py-1 rounded-lg bg-[var(--bg-hover)] text-xs text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
            <span>刷新图谱</span>
          </button>
          <CloseButton onClick={onClose} />
        </div>
      </div>

      <div className="p-4 bg-[var(--bg-canvas)] flex items-center justify-center overflow-hidden">
        {nodes.length === 0 ? (
          <div className="py-20 text-xs text-[var(--text-muted)]">当前工作区暂无 Markdown 笔记</div>
        ) : (
          <svg viewBox="0 0 820 500" className="w-full h-[500px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/40">
            <defs>
              <marker id="mf-graph-arrow" markerWidth="8" markerHeight="8" refX="14" refY="4" orient="auto">
                <path d="M0,1 L7,4 L0,7 Z" fill="#38bdf8" fillOpacity="0.65" />
              </marker>
            </defs>

            {/* Edges */}
            {validEdges.map((edge, idx) => {
              const s = nodeMap.get(edge.sourcePath);
              const t = edge.resolvedPath ? nodeMap.get(edge.resolvedPath) : null;
              if (!s || !t) return null;
              const isHighlighted = !hoveredPath || (edge.sourcePath === hoveredPath || edge.resolvedPath === hoveredPath);
              return (
                <line
                  key={`${edge.sourcePath}-${edge.resolvedPath}-${idx}`}
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  stroke={isHighlighted ? '#38bdf8' : '#71717a'}
                  strokeOpacity={hoveredPath ? (isHighlighted ? 0.85 : 0.15) : 0.45}
                  strokeWidth={isHighlighted ? 1.8 : 1}
                  markerEnd="url(#mf-graph-arrow)"
                />
              );
            })}

            {/* Nodes */}
            {positionedNodes.map((node) => {
              const isActive = activeFilePath && node.path.toLowerCase() === activeFilePath.toLowerCase();
              const isDimmed = Boolean(hoveredPath && !connectedToHovered.has(node.path));
              const radius = Math.min(18, 7 + node.degree * 2);

              return (
                <g
                  key={node.path}
                  transform={`translate(${node.x}, ${node.y})`}
                  onMouseEnter={() => setHoveredPath(node.path)}
                  onMouseLeave={() => setHoveredPath(null)}
                  onClick={() => {
                    onSelectNote(node.path);
                    onClose();
                  }}
                  className="cursor-pointer transition-opacity"
                  style={{ opacity: isDimmed ? 0.25 : 1 }}
                >
                  <circle
                    r={radius}
                    fill={isActive ? '#0ea5e9' : node.degree > 0 ? '#38bdf8' : '#71717a'}
                    stroke="#ffffff"
                    strokeWidth={isActive ? 2.5 : 1.2}
                  />
                  <text
                    y={radius + 14}
                    textAnchor="middle"
                    className="fill-[var(--text-primary)] text-[11px] font-medium select-none pointer-events-none"
                  >
                    {node.title.length > 16 ? `${node.title.slice(0, 15)}…` : node.title}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </Modal>
  );
};
