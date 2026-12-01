/**
 * @file src/components/QuickOpenModal.tsx
 * @description 基于 cmdk 实现的 Ctrl+P 快速打开与全局命令面板，支持最近打开历史、工作区文档模糊搜索与 `>` 命令模式
 * @module 模态弹窗模块
 */
import React, { useMemo, useState, useEffect } from 'react';
import { Command } from 'cmdk';
import { Search, FileText, CornerDownLeft, Clock, Terminal } from 'lucide-react';
import { FileItem } from '../types/electron';
import type { RecentFileEntry } from '../utils/sessionStorage';
import { Modal } from './ui/Modal';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  onExecute: () => void;
}

interface QuickOpenModalProps {
  isOpen: boolean;
  onClose: () => void;
  fileTree: FileItem[];
  onSelectFile: (filePath: string, fileName: string) => void;
  activeFilePath?: string;
  recentFiles?: RecentFileEntry[];
  commands?: PaletteCommand[];
}

interface FlatFile {
  name: string;
  path: string;
  dirName: string;
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({
  isOpen,
  onClose,
  fileTree,
  onSelectFile,
  activeFilePath,
  recentFiles = [],
  commands = [],
}) => {
  const [inputVal, setInputVal] = useState('');

  useEffect(() => {
    if (isOpen) setInputVal('');
  }, [isOpen]);

  const isCommandMode = inputVal.trimStart().startsWith('>');
  const normalizedCommandFilter = isCommandMode ? inputVal.trimStart().slice(1).trim().toLowerCase() : '';

  const flatFiles = useMemo(() => {
    const list: FlatFile[] = [];
    const traverse = (items: FileItem[], currentDir = '') => {
      for (const item of items) {
        if (item.isDirectory) {
          if (item.children) {
            traverse(item.children, currentDir ? `${currentDir}/${item.name}` : item.name);
          }
        } else {
          list.push({
            name: item.name,
            path: item.path,
            dirName: currentDir || '根目录',
          });
        }
      }
    };
    traverse(fileTree);
    return list;
  }, [fileTree]);

  const filteredCommands = useMemo(() => {
    if (!isCommandMode) return [];
    if (!normalizedCommandFilter) return commands;
    return commands.filter(
      cmd =>
        cmd.label.toLowerCase().includes(normalizedCommandFilter) ||
        cmd.category.toLowerCase().includes(normalizedCommandFilter) ||
        (cmd.shortcut && cmd.shortcut.toLowerCase().includes(normalizedCommandFilter))
    );
  }, [isCommandMode, normalizedCommandFilter, commands]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="快速打开与命令面板" align="top" maxWidthClass="max-w-xl" className="rounded-xl">
      <Command label="快速打开文档或执行命令" shouldFilter={!isCommandMode} className="w-full flex flex-col">
        <div className="flex items-center px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] gap-2.5">
          {isCommandMode ? (
            <Terminal className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <Search className="w-5 h-5 text-sky-400 shrink-0" />
          )}
          <Command.Input
            autoFocus
            value={inputVal}
            onValueChange={setInputVal}
            placeholder={
              isCommandMode
                ? '输入命令名称或类别执行操作...'
                : '搜索文档，或输入 > 切换全局命令面板...'
            }
            className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--text-heading)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={() => setInputVal(isCommandMode ? '' : '> ')}
            className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
              isCommandMode
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                : 'bg-[var(--bg-hover)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-sky-400'
            }`}
            title="切换命令模式 / 文件搜索"
          >
            {isCommandMode ? '命令模式' : '> 命令'}
          </button>
          <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
            ESC
          </kbd>
        </div>

        <Command.List className="max-h-[380px] overflow-y-auto p-1.5 space-y-0.5">
          <Command.Empty className="py-12 text-center text-xs text-[var(--text-muted)]">
            {isCommandMode
              ? '未匹配到可执行命令'
              : flatFiles.length === 0 && recentFiles.length === 0
                ? '当前暂无最近打开记录或工作区文件（输入 > 可打开命令面板）'
                : '未匹配到相关文档'}
          </Command.Empty>

          {isCommandMode ? (
            filteredCommands.map((cmd) => (
              <Command.Item
                key={cmd.id}
                value={`${cmd.category} ${cmd.label} ${cmd.shortcut || ''}`}
                onSelect={() => {
                  onClose();
                  cmd.onExecute();
                }}
                className="group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs transition-colors text-[var(--text-primary)] data-[selected=true]:bg-emerald-500/15 data-[selected=true]:text-emerald-400"
              >
                <div className="flex items-center gap-2.5 truncate flex-1 min-w-0">
                  <Terminal className="w-3.5 h-3.5 shrink-0 text-emerald-400/80" />
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-muted)] shrink-0">
                    {cmd.category}
                  </span>
                  <span className="font-medium truncate">{cmd.label}</span>
                </div>
                {cmd.shortcut && (
                  <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-subtle)] shrink-0 ml-3">
                    {cmd.shortcut}
                  </kbd>
                )}
              </Command.Item>
            ))
          ) : (
            <>
              {recentFiles.length > 0 && (
                <Command.Group
                  heading="最近打开"
                  className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[var(--text-muted)] [&_[cmdk-group-heading]]:uppercase"
                >
                  {recentFiles.map((file) => {
                    const isActive = file.path === activeFilePath;
                    return (
                      <Command.Item
                        key={`recent-${file.path}`}
                        value={`recent ${file.name} ${file.path}`}
                        onSelect={() => {
                          onSelectFile(file.path, file.name);
                          onClose();
                        }}
                        className="group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs transition-colors text-[var(--text-primary)] data-[selected=true]:bg-sky-500/15 data-[selected=true]:text-sky-400"
                      >
                        <div className="flex items-center gap-2.5 truncate flex-1 min-w-0">
                          <Clock className="w-3.5 h-3.5 shrink-0 text-amber-400/80 group-data-[selected=true]:text-sky-400" />
                          <span className="font-medium truncate">{file.name}</span>
                          <span className="text-[11px] text-[var(--text-muted)] truncate">{file.path}</span>
                        </div>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium shrink-0 ml-2">
                            当前打开
                          </span>
                        )}
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              )}

              {flatFiles.length > 0 && (
                <Command.Group
                  heading="工作区文档"
                  className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[var(--text-muted)] [&_[cmdk-group-heading]]:uppercase"
                >
                  {flatFiles.map((file) => {
                    const isActive = file.path === activeFilePath;
                    return (
                      <Command.Item
                        key={file.path}
                        value={`${file.name} ${file.dirName} ${file.path}`}
                        onSelect={() => {
                          onSelectFile(file.path, file.name);
                          onClose();
                        }}
                        className="group flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-xs transition-colors text-[var(--text-primary)] data-[selected=true]:bg-sky-500/15 data-[selected=true]:text-sky-400"
                      >
                        <div className="flex items-center gap-2.5 truncate flex-1 min-w-0">
                          <FileText className="w-4 h-4 shrink-0 text-zinc-400 group-data-[selected=true]:text-sky-400" />
                          <span className="font-medium truncate">{file.name}</span>
                          <span className="text-[11px] text-[var(--text-muted)] truncate">{file.dirName}</span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-3">
                          {isActive && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                              当前打开
                            </span>
                          )}
                          <span className="hidden group-data-[selected=true]:flex items-center gap-1 text-[10px] text-sky-400 font-mono">
                            <span>打开</span>
                            <CornerDownLeft className="w-3 h-3" />
                          </span>
                        </div>
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              )}
            </>
          )}
        </Command.List>

        <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--status-bar-bg)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>
            {isCommandMode ? `共 ${filteredCommands.length} 条命令` : `工作区 ${flatFiles.length} 个文档 · ${recentFiles.length} 条最近记录`}
          </span>
          <div className="flex items-center gap-3">
            <span>↑↓ 选择</span>
            <span>回车 {isCommandMode ? '执行' : '打开'}</span>
            <span>&gt; 命令面板</span>
          </div>
        </div>
      </Command>
    </Modal>
  );
};
