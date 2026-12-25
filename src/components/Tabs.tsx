/**
 * @file src/components/Tabs.tsx
 * @description 多文档顶部标签页切换栏，支持切换、未保存圆点提示、打开文件按钮、双击空白新建文档及中键/按钮关闭
 * @module 多标签页模块
 */
import React from 'react';
import { FileJson2, FileText, Plus, X } from 'lucide-react';
import { getDocumentBadgeLabel, isDocxFile, isJsonFile, isPlainTextFile } from '../utils/fileTypes';

export interface TabItem {
  id: string;
  name: string;
  path?: string;
  content: string;
  isDirty?: boolean;
  scrollTop?: number;
  encoding?: 'utf-8' | 'gbk';
}

interface TabsProps {
  tabs: TabItem[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, e: React.MouseEvent) => void;
  onNewTab: () => void;
  onOpenFile: () => void;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onOpenFile,
}) => {
  return (
    <div 
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) onNewTab();
      }}
      onWheel={(e) => {
        if (e.currentTarget) {
          e.currentTarget.scrollLeft += e.deltaY;
        }
      }}
      className="flex items-center bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] px-2 pt-1.5 overflow-x-auto select-none no-scrollbar"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        const targetName = tab.path || tab.name;
        const isJson = isJsonFile(targetName);
        const isTxt = isPlainTextFile(targetName);
        const isDocx = isDocxFile(targetName);
        const badge = getDocumentBadgeLabel(targetName);
        return (
          <div
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            onMouseDown={(e) => {
              // 鼠标中键点击关闭标签页
              if (e.button === 1) {
                e.preventDefault();
                e.stopPropagation();
                onCloseTab(tab.id, e);
              }
            }}
            className={`group relative flex items-center gap-2 px-3 py-1.5 text-xs rounded-t-md cursor-pointer transition-colors duration-75 border-t border-x ${
              isActive
                ? 'mf-tab-active bg-[var(--bg-canvas)] text-[var(--text-heading)] font-medium border-[var(--border-subtle)] border-b-transparent shadow-sm'
                : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border-transparent'
            }`}
            style={{ maxWidth: '200px' }}
            title={tab.path || tab.name}
          >
            {isJson ? (
              <FileJson2
                className={`w-3.5 h-3.5 shrink-0 ${
                  isActive ? 'text-cyan-600 dark:text-cyan-400' : 'text-cyan-500/70'
                }`}
              />
            ) : (
              <FileText
                className={`w-3.5 h-3.5 shrink-0 ${
                  isDocx
                    ? isActive
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-blue-500/75'
                    : isTxt
                      ? isActive
                        ? 'text-amber-500 dark:text-amber-400'
                        : 'text-amber-500/70'
                      : isActive
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--text-muted)]'
                }`}
              />
            )}
            <span className="truncate">{tab.name}</span>
            {badge && (
              <span
                className={`shrink-0 px-1 py-px rounded text-[9px] font-mono font-semibold leading-none border ${
                  isDocx
                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25'
                    : isJson
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/25'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/25'
                }`}
              >
                {badge}
              </span>
            )}

            {/* 未保存状态圆点与关闭按钮 */}
            <div className="flex items-center ml-1">
              {tab.isDirty && (
                <span className="w-2 h-2 rounded-full bg-[var(--accent)] group-hover:hidden" />
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id, e);
                }}
                className={`p-0.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors ${
                  tab.isDirty
                    ? 'hidden group-hover:block'
                    : isActive
                      ? 'opacity-70 hover:opacity-100'
                      : 'opacity-0 group-hover:opacity-100'
                }`}
                title="关闭标签 (Ctrl+W 或 鼠标中键)"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}

      {/* 打开文件按钮 */}
      <button
        type="button"
        onClick={onOpenFile}
        className="p-1 ml-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] rounded transition-colors"
        title="打开文件 (Ctrl+O)"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
