/**
 * @file src/components/editor/CodeLangPickerPopover.tsx
 * @description 代码块右下角语言标签点击弹出的内联语言选择与搜索浮窗
 * @module 核心编辑器子组件
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Code2, Search } from 'lucide-react';

export interface CodeLangPickerState {
  isOpen: boolean;
  anchorRect: { left: number; top: number; right: number; bottom: number };
  currentLang: string;
  blockEl: HTMLElement | null;
}

interface CodeLangPickerPopoverProps {
  state: CodeLangPickerState;
  onSelect: (lang: string, blockEl: HTMLElement | null) => void;
  onClose: () => void;
}

const POPULAR_LANGUAGES = [
  'text',
  'ts',
  'typescript',
  'js',
  'javascript',
  'vue',
  'svelte',
  'astro',
  'jsx',
  'tsx',
  'html',
  'css',
  'scss',
  'less',
  'wxml',
  'wxss',
  'json',
  'yaml',
  'markdown',
  'python',
  'bash',
  'shell',
  'powershell',
  'sql',
  'java',
  'go',
  'rust',
  'c',
  'cpp',
  'csharp',
  'php',
  'xml',
  'diff',
  'dockerfile',
  'mermaid',
  'echarts',
  'plantuml',
  'math',
];

function getAvailableLanguages(): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  const push = (lang: string) => {
    const clean = lang.trim().toLowerCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    list.push(clean);
  };

  POPULAR_LANGUAGES.forEach(push);

  try {
    const hljs = (window as any).hljs;
    if (hljs && typeof hljs.listLanguages === 'function') {
      const registered: string[] = hljs.listLanguages();
      registered.slice().sort().forEach(push);
    }
  } catch {
    // 忽略 hljs 尚未就绪时的枚举异常
  }

  return list;
}

export const CodeLangPickerPopover: React.FC<CodeLangPickerPopoverProps> = ({
  state,
  onSelect,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState('');
  const [hasTyped, setHasTyped] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const allLanguages = useMemo(() => (state.isOpen ? getAvailableLanguages() : []), [state.isOpen]);

  const filteredLanguages = useMemo(() => {
    const q = hasTyped ? query.trim().toLowerCase() : '';
    if (!q) {
      return allLanguages;
    }
    const prefixMatches: string[] = [];
    const substringMatches: string[] = [];
    for (const lang of allLanguages) {
      if (lang.startsWith(q)) {
        prefixMatches.push(lang);
      } else if (lang.includes(q)) {
        substringMatches.push(lang);
      }
    }
    return [...prefixMatches, ...substringMatches];
  }, [allLanguages, query, hasTyped]);

  useEffect(() => {
    if (!state.isOpen) return;
    const initial = state.currentLang || 'text';
    setQuery(initial);
    setHasTyped(false);
    const idx = allLanguages.indexOf(initial.toLowerCase());
    setActiveIndex(idx >= 0 ? idx : 0);

    const rafId = requestAnimationFrame(() => {
      const input = inputRef.current;
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [state.isOpen, state.currentLang, state.blockEl, allLanguages]);

  useEffect(() => {
    if (!state.isOpen) return;
    const handleMouseDownOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handleMouseDownOutside, true);
    return () => window.removeEventListener('mousedown', handleMouseDownOutside, true);
  }, [state.isOpen, onClose]);

  useEffect(() => {
    if (!state.isOpen || !listRef.current) return;
    const activeItem = listRef.current.querySelector(`[data-lang-index="${activeIndex}"]`) as HTMLElement | null;
    activeItem?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, state.isOpen, filteredLanguages]);

  if (!state.isOpen) return null;

  const popoverWidth = 224;
  const preferredMaxHeight = 236;
  const margin = 8;
  const gap = 6;
  const left = Math.max(
    margin,
    Math.min(window.innerWidth - popoverWidth - margin, state.anchorRect.right - popoverWidth)
  );
  const spaceAbove = state.anchorRect.top - margin - gap;
  const spaceBelow = window.innerHeight - state.anchorRect.bottom - margin - gap;
  const openAbove = spaceAbove >= 160 || spaceAbove >= spaceBelow;
  const listMaxHeight = Math.max(
    96,
    Math.min(188, (openAbove ? spaceAbove : spaceBelow) - 42)
  );

  const positionStyle: React.CSSProperties = openAbove
    ? {
        position: 'fixed',
        left,
        bottom: window.innerHeight - state.anchorRect.top + gap,
        width: popoverWidth,
        maxHeight: Math.min(preferredMaxHeight, Math.max(140, spaceAbove)),
        zIndex: 10050,
      }
    : {
        position: 'fixed',
        left,
        top: state.anchorRect.bottom + gap,
        width: popoverWidth,
        maxHeight: Math.min(preferredMaxHeight, Math.max(140, spaceBelow)),
        zIndex: 10050,
      };

  const commitSelection = (lang: string) => {
    const clean = lang.trim().toLowerCase() || 'text';
    onSelect(clean, state.blockEl);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      if (filteredLanguages.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filteredLanguages.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      if (filteredLanguages.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filteredLanguages.length) % filteredLanguages.length);
      }
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      if (filteredLanguages.length > 0) {
        const chosen = filteredLanguages[Math.min(activeIndex, filteredLanguages.length - 1)];
        commitSelection(chosen);
      } else if (query.trim()) {
        commitSelection(query);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div
      ref={popoverRef}
      style={positionStyle}
      className="flex flex-col bg-white dark:bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-xl shadow-2xl overflow-hidden text-xs select-none"
      data-testid="code-lang-picker-popover"
    >
      <div className="flex items-center gap-1.5 px-2.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/60">
        <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHasTyped(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="输入或选择语言..."
          className="w-full bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none font-mono text-xs"
          data-testid="code-lang-picker-input"
        />
      </div>

      <div
        ref={listRef}
        style={{ maxHeight: listMaxHeight }}
        className="overflow-y-auto py-1"
      >
        {filteredLanguages.length > 0 ? (
          filteredLanguages.map((lang, idx) => {
            const isCurrent = lang === state.currentLang.toLowerCase();
            const isActive = idx === activeIndex;
            return (
              <button
                key={lang}
                type="button"
                data-lang-index={idx}
                data-lang-value={lang}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => commitSelection(lang)}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-left font-mono transition-colors ${
                  isActive
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Code2 className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  <span>{lang}</span>
                </span>
                {isCurrent && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
              </button>
            );
          })
        ) : (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => commitSelection(query || 'text')}
            className="w-full flex items-center justify-between px-3 py-2 text-left text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 font-mono"
          >
            <span>使用自定义: {query.trim().toLowerCase() || 'text'}</span>
            <span className="text-[10px] opacity-70">Enter</span>
          </button>
        )}
      </div>
    </div>
  );
};
