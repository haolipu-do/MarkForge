/**
 * @file src/components/editor/WikiLinkAutocomplete.tsx
 * @description 编辑器内输入 `[[` 时弹出的工作区双链笔记自动补全浮窗
 * @module 核心编辑器子组件
 */
import React from 'react';
import { Link2 } from 'lucide-react';
import type { FileItem } from '../../types/electron';

interface WikiLinkAutocompleteProps {
  isOpen: boolean;
  position: { top: number; left: number } | null;
  query: string;
  items: { name: string; relPath: string; path: string }[];
  activeIndex: number;
  onSelect: (noteTitle: string) => void;
}

/**
 * 将工作区文件树扁平化提取为可供双链自动补全的 Markdown 笔记列表
 */
export function flattenMarkdownNotes(
  tree: FileItem[],
  prefix = ''
): { name: string; relPath: string; path: string }[] {
  const out: { name: string; relPath: string; path: string }[] = [];
  for (const item of tree) {
    if (item.isDirectory) {
      if (item.children) {
        out.push(...flattenMarkdownNotes(item.children, prefix ? `${prefix}/${item.name}` : item.name));
      }
    } else if (/\.(md|markdown)$/i.test(item.name)) {
      out.push({
        name: item.name.replace(/\.(md|markdown)$/i, ''),
        relPath: prefix ? `${prefix}/${item.name}` : item.name,
        path: item.path,
      });
    }
  }
  return out;
}

export const WikiLinkAutocomplete: React.FC<WikiLinkAutocompleteProps> = ({
  isOpen,
  position,
  query,
  items,
  activeIndex,
  onSelect,
}) => {
  if (!isOpen || !position) return null;

  return (
    <div
      style={{
        top: `${Math.min(window.innerHeight - 230, Math.max(48, position.top))}px`,
        left: `${Math.min(window.innerWidth - 280, Math.max(12, position.left))}px`,
      }}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-[9999] w-64 max-h-52 overflow-y-auto rounded-xl bg-white dark:bg-[var(--bg-card)] border border-[var(--border-strong)] shadow-2xl p-1.5 text-xs select-none"
    >
      <div className="px-2 py-1 text-[10px] font-semibold text-[var(--text-muted)] uppercase flex items-center justify-between">
        <span>插入双链笔记</span>
        {query && <span className="font-mono text-sky-600 dark:text-sky-400">[[{query}</span>}
      </div>

      {items.length === 0 ? (
        <div className="px-2.5 py-3 text-[11px] text-[var(--text-muted)] text-center">
          未匹配到现有笔记，可直接输入完成 `[[笔记名]]`
        </div>
      ) : (
        items.map((item, idx) => (
          <button
            key={item.path}
            type="button"
            onClick={() => onSelect(item.name)}
            className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
              idx === activeIndex
                ? 'bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 font-medium'
                : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
            }`}
          >
            <div className="flex items-center gap-1.5 truncate min-w-0">
              <Link2 className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
              <span className="truncate">{item.name}</span>
            </div>
            <span className="text-[10px] text-[var(--text-muted)] truncate max-w-[90px]">{item.relPath}</span>
          </button>
        ))
      )}
    </div>
  );
};
