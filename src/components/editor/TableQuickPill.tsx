/**
 * @file src/components/editor/TableQuickPill.tsx
 * @description 光标位于表格内部时在编辑器右上角呈现的紧凑型快捷控制胶囊（加行、删行、展开工具箱）
 * @module 核心编辑器子组件
 */
import React from 'react';
import { Table } from 'lucide-react';
import { TableContext } from '../../utils/tableOperations';

interface TableQuickPillProps {
  tableContext: TableContext;
  onAction: (action: string) => void;
  onToggleToolbox: () => void;
}

/**
 * 光标位于表格内时在编辑区右上角显示的快捷控制胶囊
 */
export const TableQuickPill: React.FC<TableQuickPillProps> = ({
  tableContext,
  onAction,
  onToggleToolbox,
}) => {
  if (!tableContext.inTable) return null;

  return (
    <div className="table-quick-pill absolute top-12 right-6 z-20 flex items-center gap-1.5 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border border-slate-300 dark:border-sky-500/40 rounded-full pl-3 pr-1.5 py-1 shadow-xl dark:shadow-2xl text-xs animate-in fade-in slide-in-from-top-2">
      <Table className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
      <span className="font-semibold text-slate-800 dark:text-zinc-100 text-[11px]">
        第 {tableContext.rowIndex + 1}/{tableContext.totalRows}行 · {tableContext.colIndex + 1}/{tableContext.totalCols}列
      </span>
      <div className="h-3 w-[1px] bg-slate-300 dark:bg-zinc-700 mx-0.5" />
      <button
        onClick={() => onAction('insert-row-below')}
        className="px-2 py-0.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 dark:border-emerald-500/35 text-[10px] font-semibold transition-colors"
        title="在下方插入新行 (Ctrl+Enter)"
      >
        +加行
      </button>
      <button
        onClick={() => onAction('delete-row')}
        className="px-2 py-0.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 text-rose-700 dark:text-rose-300 border border-rose-500/30 dark:border-rose-500/35 text-[10px] font-semibold transition-colors"
        title="删除当前行 (Ctrl+Shift+退格)"
      >
        -删行
      </button>
      <button
        onClick={onToggleToolbox}
        className="px-2.5 py-0.5 rounded-full bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white text-[10px] font-medium shadow-sm transition-transform active:scale-95"
        title="展开完整表格工具箱 (Ctrl+T)"
      >
        表格工具箱 ⚙️
      </button>
    </div>
  );
};
