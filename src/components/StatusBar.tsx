/**
 * @file src/components/StatusBar.tsx
 * @description 底部状态栏组件，显示词数/字符数/阅读时长、保存状态、源码模式与开发者工具开关及大纲快捷入口
 * @module 底部状态栏模块
 */
import React, { useState, useRef, useEffect } from 'react';
import { AlignLeft, Clock, Code2, CheckCircle, ListTree, Pin, Terminal, Minus, Plus, RotateCcw } from 'lucide-react';
import type { EditorMode } from './Editor';
import type { ContentWidthPreset, EditorPrefs } from '../utils/editorPrefs';

interface StatusBarProps {
  stats: {
    words: number;
    chars: number;
    readTime: number;
  };
  isSaved: boolean;
  lineEnding?: 'CRLF' | 'LF';
  onToggleLineEnding?: () => void;
  isTypewriterMode?: boolean;
  isFocusMode?: boolean;
  isAlwaysOnTop?: boolean;
  onOpenOutline?: () => void;
  editorMode?: EditorMode;
  onToggleSourceMode?: () => void;
  isDevToolsOpen?: boolean;
  onToggleDevTools?: () => void;
  fileKind?: 'markdown' | 'txt' | 'json' | 'docx';
  textEncoding?: 'utf-8' | 'gbk';
  editorPrefs?: EditorPrefs;
  onChangeEditorPrefs?: (patch: Partial<EditorPrefs>) => void;
  onResetEditorPrefs?: () => void;
  isPortable?: boolean;
}

const MODE_LABEL_MAP: Record<EditorMode, string> = {
  ir: 'Markdown (即时渲染)',
  wysiwyg: '所见即所得',
  source: '源代码模式',
  split: '分屏预览',
};

export const StatusBar: React.FC<StatusBarProps> = ({
  stats,
  isSaved,
  lineEnding = 'CRLF',
  onToggleLineEnding,
  isTypewriterMode,
  isFocusMode,
  isAlwaysOnTop,
  onOpenOutline,
  editorMode = 'wysiwyg',
  onToggleSourceMode,
  isDevToolsOpen = false,
  onToggleDevTools,
  fileKind = 'markdown',
  textEncoding = 'utf-8',
  editorPrefs,
  onChangeEditorPrefs,
  onResetEditorPrefs,
  isPortable = false,
}) => {
  const [showPrefsPopover, setShowPrefsPopover] = useState(false);
  const prefsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showPrefsPopover) return;
    const onOutside = (e: MouseEvent) => {
      if (prefsRef.current && !prefsRef.current.contains(e.target as Node)) {
        setShowPrefsPopover(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPrefsPopover(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [showPrefsPopover]);

  const zoomPercent = editorPrefs?.zoomPercent ?? 100;
  const contentWidth: ContentWidthPreset = editorPrefs?.contentWidth ?? 'full';
  const lineHeight = editorPrefs?.lineHeight ?? null;

  const isSourceActive = editorMode === 'source';
  const isTxt = fileKind === 'txt';
  const isJson = fileKind === 'json';
  const isDocx = fileKind === 'docx';
  const isNonMarkdown = isTxt || isJson || isDocx;

  return (
    <footer className="h-6 bg-[var(--status-bar-bg)] border-t border-[var(--border-subtle)] flex items-center justify-between px-3 text-[11px] text-[var(--text-muted)] select-none shrink-0">
      {/* 左侧：文档模式标识、源码快捷键及 DevTools 触发器 */}
      <div className="flex items-center gap-2">
        {isDocx ? (
          <div
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-medium"
            title="当前为 Word (.docx) 只读查看器模式（不可编辑）"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Word 只读预览</span>
          </div>
        ) : isJson ? (
          <div
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 font-medium"
            title="当前为 JSON 自动格式化与语法高亮查看/编辑模式"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>JSON 高亮模式</span>
          </div>
        ) : isTxt ? (
          <div
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-medium"
            title="当前为纯文本查看/编辑模式（跳过 Markdown 语法解析）"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>TXT 纯文本模式</span>
          </div>
        ) : (
          <button
            onClick={onToggleSourceMode}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer font-medium ${
              isSourceActive
                ? 'bg-[var(--accent-light)] text-[var(--accent)] border border-[var(--accent)]/40'
                : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)] hover:text-[var(--accent)]'
            }`}
            title={isSourceActive ? '退出源代码模式，返回富文本编辑 (Ctrl+/)' : '启用源代码模式 (Ctrl+/)'}
          >
            <Code2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{MODE_LABEL_MAP[editorMode] || 'Markdown (GFM)'}</span>
          </button>
        )}
        <button
          onClick={onToggleDevTools}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
            isDevToolsOpen
              ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40 font-medium'
              : 'hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-emerald-700 dark:hover:text-emerald-400'
          }`}
          title={isDevToolsOpen ? '关闭开发者模式 DevTools (F12)' : '打开开发者模式 DevTools (F12)'}
        >
          <Terminal className="w-3 h-3" />
          <span>开发者模式</span>
        </button>
        {!isNonMarkdown && (
          <>
            <span>•</span>
            <button
              onClick={onOpenOutline}
              className="flex items-center gap-1 hover:text-[var(--accent)] cursor-pointer transition-colors"
              title="点击打开侧边栏大纲树 (Ctrl+Alt+O)"
            >
              <ListTree className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>大纲</span>
            </button>
          </>
        )}
        {!isDocx && (
          <>
            <span>•</span>
            <span>{(isTxt ? textEncoding : 'utf-8').toUpperCase()}</span>
            <span>•</span>
            <button
              onClick={onToggleLineEnding}
              className="hover:text-[var(--accent)] cursor-pointer font-mono font-medium transition-colors"
              title="点击切换换行符格式 (CRLF / LF)"
            >
              {lineEnding}
            </button>
          </>
        )}
        <span>•</span>
        <div className="flex items-center gap-1">
          <CheckCircle className={`w-3 h-3 ${isDocx ? 'text-blue-600 dark:text-blue-400' : isSaved ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`} />
          <span>{isDocx ? '只读模式（不写回原文件）' : isSaved ? '已保存至本地' : '未保存变更'}</span>
        </div>

        {/* 创作辅助模式徽章 */}
        {(isTypewriterMode || isFocusMode || isAlwaysOnTop) && (
          <div className="hidden sm:flex items-center gap-1.5 ml-1">
            {isTypewriterMode && (
              <span className="px-1.5 py-0.2 rounded text-[9px] bg-sky-500/10 text-sky-400 border border-sky-500/20 font-medium">
                打字机
              </span>
            )}
            {isFocusMode && (
              <span className="px-1.5 py-0.2 rounded text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                专注
              </span>
            )}
            {isAlwaysOnTop && (
              <span className="flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">
                <Pin className="w-2.5 h-2.5" />
                置顶
              </span>
            )}
          </div>
        )}
      </div>

      {/* 右侧：字数统计、换行符与实时保存状态 */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-1">
          <AlignLeft className="w-3 h-3" />
          <span>{stats.words} 词</span>
        </div>
        <span>•</span>
        <span>{stats.chars} 字符</span>
        <span>•</span>
        <div className="flex items-center gap-1">
          <Clock className="w-3 h-3" />
          <span>阅读约 {stats.readTime} 分钟</span>
        </div>
        {isPortable && (
          <span
            className="px-1.5 py-px rounded text-[9px] bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/30 font-medium"
            title="当前运行于绿色便携模式，所有配置与草稿随程序目录存放"
          >
            便携
          </span>
        )}
        <span>•</span>
        <div ref={prefsRef} className="relative">
          <button
            type="button"
            onClick={() => setShowPrefsPopover(prev => !prev)}
            className="px-1.5 py-0.5 rounded font-mono text-[10px] text-[var(--text-primary)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            title="调整编辑器缩放、行高与阅读宽度（也支持 Ctrl+滚轮）"
          >
            {zoomPercent}%
          </button>

          {showPrefsPopover && (
            <div className="absolute right-0 bottom-full mb-2 w-64 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-strong)] shadow-2xl p-3 z-50 text-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-heading)]">排版与缩放</span>
                <button
                  type="button"
                  onClick={() => onResetEditorPrefs?.()}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  title="恢复主题默认排版"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>重置</span>
                </button>
              </div>

              {/* 缩放比例 */}
              <div className="space-y-1">
                <div className="text-[10px] text-[var(--text-muted)] flex items-center justify-between">
                  <span>正文字号缩放</span>
                  <span className="font-mono">{zoomPercent}%</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onChangeEditorPrefs?.({ zoomPercent: Math.max(70, zoomPercent - 10) })}
                    className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    title="缩小 (Ctrl+-)"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="range"
                    min={70}
                    max={200}
                    step={10}
                    value={zoomPercent}
                    onChange={(e) => onChangeEditorPrefs?.({ zoomPercent: Number(e.target.value) })}
                    className="flex-1 accent-sky-500 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => onChangeEditorPrefs?.({ zoomPercent: Math.min(200, zoomPercent + 10) })}
                    className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    title="放大 (Ctrl+=)"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* 阅读宽度 */}
              <div className="space-y-1">
                <div className="text-[10px] text-[var(--text-muted)]">阅读宽度</div>
                <div className="grid grid-cols-4 gap-1">
                  {([
                    { id: 'compact', label: '窄屏' },
                    { id: 'standard', label: '标准' },
                    { id: 'wide', label: '宽屏' },
                    { id: 'full', label: '铺满' },
                  ] as const).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeEditorPrefs?.({ contentWidth: opt.id })}
                      className={`py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                        contentWidth === opt.id
                          ? 'bg-[var(--accent-light)] text-[var(--accent)] border-[var(--accent)]/40 font-semibold'
                          : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 行高 */}
              <div className="space-y-1">
                <div className="text-[10px] text-[var(--text-muted)]">行间距</div>
                <div className="grid grid-cols-3 gap-1">
                  {([
                    { val: 1.5, label: '紧凑 1.5' },
                    { val: null, label: '主题默认' },
                    { val: 1.95, label: '舒展 1.95' },
                  ] as const).map(opt => (
                    <button
                      key={String(opt.val)}
                      type="button"
                      onClick={() => onChangeEditorPrefs?.({ lineHeight: opt.val })}
                      className={`py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                        lineHeight === opt.val
                          ? 'bg-[var(--accent-light)] text-[var(--accent)] border-[var(--accent)]/40 font-semibold'
                          : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
};
