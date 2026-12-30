/**
 * @file src/components/editor/SlashInsertMenu.tsx
 * @description 编辑器快捷排版插块组件：同时提供右下角悬浮“快捷排版”按钮与行内输入 `/` 触发的键盘指令浮窗
 * @module 核心编辑器子组件
 */
import React from 'react';
import {
  Table,
  AlertTriangle,
  Sigma,
  GitBranch,
  Sparkles,
  Columns,
  Code2,
  CheckSquare,
  Calendar,
  Clock,
  ListTree,
  Lightbulb,
} from 'lucide-react';

export interface SlashItem {
  id: string;
  label: string;
  desc: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  getTemplate: () => string;
}

function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SLASH_ITEMS: SlashItem[] = [
  {
    id: 'callout-note',
    label: '提示块 (Callout Note)',
    desc: 'GitHub 风格高亮卡片',
    keywords: 'note callout tip info 提示 卡片',
    icon: AlertTriangle,
    color: 'text-sky-600 dark:text-sky-400',
    getTemplate: () => '\n> [!NOTE]\n> 这里是重要提示信息内容。\n\n',
  },
  {
    id: 'callout-tip',
    label: '技巧块 (Callout Tip)',
    desc: '翠绿风格最佳实践提示',
    keywords: 'tip hint best 技巧 建议 提示',
    icon: Lightbulb,
    color: 'text-emerald-600 dark:text-emerald-400',
    getTemplate: () => '\n> [!TIP]\n> 这里是实用技巧或建议内容。\n\n',
  },
  {
    id: 'callout-warning',
    label: '警告块 (Callout Warning)',
    desc: '琥珀金高辨识警告',
    keywords: 'warn warning alert caution 警告 注意',
    icon: AlertTriangle,
    color: 'text-amber-600 dark:text-amber-400',
    getTemplate: () => '\n> [!WARNING]\n> 注意：这里是警告提示信息。\n\n',
  },
  {
    id: 'code-block',
    label: '代码块 (Code Block)',
    desc: '带语法高亮的围栏代码',
    keywords: 'code block fence 代码',
    icon: Code2,
    color: 'text-indigo-600 dark:text-indigo-400',
    getTemplate: () => '\n```ts\n\n```\n\n',
  },
  {
    id: 'task-list',
    label: '任务清单 (Todo)',
    desc: '可勾选待办事项列表',
    keywords: 'todo task check checkbox 任务 待办 清单',
    icon: CheckSquare,
    color: 'text-teal-600 dark:text-teal-400',
    getTemplate: () => '- [ ] 待办事项 1\n- [ ] 待办事项 2\n',
  },
  {
    id: 'math',
    label: 'LaTeX 数学公式块',
    desc: 'KaTeX 高亮公式',
    keywords: 'math latex katex formula 公式 数学',
    icon: Sigma,
    color: 'text-emerald-600 dark:text-emerald-400',
    getTemplate: () => '\n$$\nE = mc^2\n$$\n\n',
  },
  {
    id: 'mermaid',
    label: 'Mermaid 流程图',
    desc: '流程图/时序图/甘特图',
    keywords: 'mermaid diagram flow chart 流程 图表',
    icon: GitBranch,
    color: 'text-purple-600 dark:text-purple-400',
    getTemplate: () =>
      '\n```mermaid\ngraph TD;\n    A[开始] --> B{判断分支};\n    B -->|是| C[执行操作];\n    B -->|否| D[结束];\n```\n\n',
  },
  {
    id: 'table',
    label: '格式化表格',
    desc: '带对齐标记的标准表格',
    keywords: 'table grid 表格',
    icon: Table,
    color: 'text-blue-600 dark:text-blue-400',
    getTemplate: () =>
      '\n| 序号 | 功能模块 | 状态 | 说明 |\n| :--- | :--- | :---: | :--- |\n| 1 | 所见即所得 | 已完成 | 极速流畅体验 |\n| 2 | 高对比深色 | 已完成 | 字体清晰锐利 |\n\n',
  },
  {
    id: 'toc',
    label: '内容目录 ([TOC])',
    desc: '自动生成文档标题目录',
    keywords: 'toc outline index 目录',
    icon: ListTree,
    color: 'text-cyan-600 dark:text-cyan-400',
    getTemplate: () => '\n[TOC]\n\n',
  },
  {
    id: 'date',
    label: '插入当前日期',
    desc: formatDate(new Date()),
    keywords: 'date today 日期 今天',
    icon: Calendar,
    color: 'text-sky-600 dark:text-sky-400',
    getTemplate: () => formatDate(new Date()),
  },
  {
    id: 'datetime',
    label: '插入日期与时间',
    desc: formatDateTime(new Date()),
    keywords: 'time now datetime 时间 日期',
    icon: Clock,
    color: 'text-amber-600 dark:text-amber-400',
    getTemplate: () => formatDateTime(new Date()),
  },
  {
    id: 'slide-break',
    label: '幻灯片分页符 (---)',
    desc: '用于 Slide 演示切页',
    keywords: 'hr divider slide page 分割 分页 幻灯片',
    icon: Columns,
    color: 'text-rose-600 dark:text-rose-400',
    getTemplate: () => '\n---\n\n',
  },
];

/**
 * 按关键词过滤斜杠指令项
 */
export function filterSlashItems(query: string): SlashItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_ITEMS;
  return SLASH_ITEMS.filter(
    item =>
      item.label.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q) ||
      item.keywords.toLowerCase().includes(q)
  );
}

interface SlashCommandPopoverProps {
  isOpen: boolean;
  position: { top: number; left: number } | null;
  query: string;
  items: SlashItem[];
  activeIndex: number;
  onSelect: (item: SlashItem) => void;
}

/**
 * 光标处输入 `/` 弹出的键盘斜杠命令浮窗
 */
export const SlashCommandPopover: React.FC<SlashCommandPopoverProps> = ({
  isOpen,
  position,
  query,
  items,
  activeIndex,
  onSelect,
}) => {
  if (!isOpen || !position) return null;

  const clampedTop = Math.min(window.innerHeight - 300, Math.max(48, position.top));
  const clampedLeft = Math.min(window.innerWidth - 290, Math.max(12, position.left));

  return (
    <div
      style={{ top: `${clampedTop}px`, left: `${clampedLeft}px` }}
      onMouseDown={(e) => e.preventDefault()}
      className="fixed z-[9999] w-[272px] max-h-72 overflow-y-auto rounded-xl bg-white dark:bg-[var(--bg-card)] border border-[var(--border-strong)] shadow-2xl p-1.5 text-xs select-none"
    >
      <div className="px-2 py-1 text-[10px] font-semibold text-[var(--text-muted)] uppercase flex items-center justify-between gap-2">
        <span>斜杠快捷指令</span>
        <span className="font-mono text-sky-600 dark:text-sky-400">
          {query ? `/${query}` : '↑↓ Enter'}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="px-2.5 py-3 text-[11px] text-[var(--text-muted)] text-center">
          未匹配到指令「/{query}」
        </div>
      ) : (
        <div className="space-y-0.5">
          {items.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2.5 cursor-pointer transition-colors ${
                  active
                    ? 'bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300'
                    : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${item.color}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{item.label}</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">{item.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface SlashInsertMenuProps {
  menuRef: React.RefObject<HTMLDivElement>;
  isOpen: boolean;
  onToggle: () => void;
  onInsert: (template: string) => void;
}

/**
 * 右下角悬浮快捷排版插块菜单
 */
export const SlashInsertMenu: React.FC<SlashInsertMenuProps> = ({
  menuRef,
  isOpen,
  onToggle,
  onInsert,
}) => (
  <div ref={menuRef} className="absolute bottom-3 right-5 z-20 flex items-center gap-1.5">
    <div className="relative">
      <button
        onClick={onToggle}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-xs font-medium shadow-lg transition-transform hover:scale-105 active:scale-95"
        title="快捷插入组件（也可在正文输入 / 呼出）"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>快捷排版</span>
      </button>

      {isOpen && (
        <div className="absolute right-0 bottom-full mb-2 w-64 max-h-80 overflow-y-auto bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl shadow-2xl p-2 z-30 text-xs animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">
              快捷插入块元素
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">输入 /</span>
          </div>

          <div className="space-y-0.5">
            {SLASH_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => onInsert(item.getTemplate())}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[var(--bg-hover)] flex items-center gap-2 text-[var(--text-primary)]"
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${item.color}`} />
                  <div className="min-w-0">
                    <div className="font-medium truncate">{item.label}</div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">{item.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  </div>
);
