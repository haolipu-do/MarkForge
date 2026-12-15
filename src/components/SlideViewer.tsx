/**
 * @file src/components/SlideViewer.tsx
 * @description 全屏 Markdown 幻灯片演示视图，智能按 `---` 分页并基于 Vditor 引擎完整渲染公式、图表、表格与代码高亮
 * @module 幻灯片演示模块
 */
import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CloseButton } from './ui/CloseButton';
import { renderMarkdownForExport } from '../utils/exportRenderer';
import { DEFAULT_THEME_STYLE, type ThemeStyleId } from '../constants/themes';

interface SlideViewerProps {
  content: string;
  isOpen: boolean;
  onClose: () => void;
  theme: 'light' | 'dark';
  themeStyle?: ThemeStyleId;
}

/**
 * 按独立 `---` 分割符将 Markdown 拆分为幻灯片分页，
 * 自动忽略文首 YAML Front Matter 与围栏代码块内的 `---`。
 */
export function splitMarkdownSlides(markdown: string): string[] {
  const lines = (markdown || '').split(/\r?\n/);
  const slides: string[] = [];
  let buf: string[] = [];
  let inCodeFence = false;
  let i = 0;

  // 若存在文首 YAML Front Matter 块则自动跳过
  if (lines[0]?.trim() === '---') {
    let endIdx = -1;
    for (let j = 1; j < lines.length; j++) {
      if (lines[j].trim() === '---') {
        endIdx = j;
        break;
      }
    }
    if (endIdx > 0) {
      i = endIdx + 1;
    }
  }

  for (; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeFence = !inCodeFence;
      buf.push(lines[i]);
      continue;
    }
    if (!inCodeFence && trimmed === '---') {
      const chunk = buf.join('\n').trim();
      if (chunk) slides.push(chunk);
      buf = [];
    } else {
      buf.push(lines[i]);
    }
  }

  const tail = buf.join('\n').trim();
  if (tail) slides.push(tail);

  return slides.length > 0 ? slides : ['# 暂无内容\n\n使用 `---` 进行幻灯片切页'];
}

export const SlideViewer: React.FC<SlideViewerProps> = ({
  content,
  isOpen,
  onClose,
  theme,
  themeStyle = DEFAULT_THEME_STYLE,
}) => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [renderedHtml, setRenderedHtml] = useState<string>('');
  const renderCacheRef = useRef<Map<string, string>>(new Map());

  const slides = React.useMemo(() => splitMarkdownSlides(content), [content]);

  // 分页数量变化或打开演示时钳制当前页码防止越界
  useEffect(() => {
    setCurrentSlide(prev => Math.min(prev, Math.max(0, slides.length - 1)));
  }, [slides.length, isOpen]);

  // 键盘翻页与退出导航
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentSlide(prev => Math.min(prev + 1, slides.length - 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentSlide(prev => Math.max(prev - 1, 0));
      } else if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, slides.length, onClose]);

  const currentContent = slides[currentSlide] || '';

  // 通过完整 Vditor 管线渲染当前页（支持 KaTeX、代码高亮、Mermaid、表格与 Callout）
  useEffect(() => {
    if (!isOpen) return;
    const cacheKey = `${themeStyle}::${theme}::${currentContent}`;
    const cached = renderCacheRef.current.get(cacheKey);
    if (cached) {
      setRenderedHtml(cached);
      return;
    }

    let cancelled = false;
    renderMarkdownForExport(currentContent, theme, themeStyle).then((html) => {
      if (cancelled) return;
      renderCacheRef.current.set(cacheKey, html);
      if (renderCacheRef.current.size > 60) {
        const firstKey = renderCacheRef.current.keys().next().value;
        if (firstKey) renderCacheRef.current.delete(firstKey);
      }
      setRenderedHtml(html);
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentContent, theme, themeStyle]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[var(--bg-canvas)] flex flex-col justify-between p-8 select-none animate-in fade-in duration-200">
      {/* 顶部控制栏 */}
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[var(--accent)]">MarkForge Slide View</span>
          <span>•</span>
          <span>快捷键: 空格/方向键切页, ESC 退出</span>
        </div>

        <CloseButton onClick={onClose} title="退出幻灯片 (ESC)" size="lg" />
      </div>

      {/* 幻灯片主画布 */}
      <div className="flex-1 flex items-center justify-center p-6 overflow-hidden">
        <div
          className="mf-slide-canvas vditor-reset w-full max-w-4xl max-h-full overflow-y-auto px-8 py-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/40 shadow-xl select-text"
          style={{ paddingBottom: '28px' }}
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      </div>

      {/* 底部翻页控制器 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCurrentSlide(prev => Math.max(prev - 1, 0))}
            disabled={currentSlide === 0}
            className="p-2 rounded-lg bg-[var(--bg-hover)] disabled:opacity-30 hover:text-[var(--accent)] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={() => setCurrentSlide(prev => Math.min(prev + 1, slides.length - 1))}
            disabled={currentSlide === slides.length - 1}
            className="p-2 rounded-lg bg-[var(--bg-hover)] disabled:opacity-30 hover:text-[var(--accent)] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="text-sm font-semibold tracking-wider text-[var(--text-muted)]">
          {currentSlide + 1} / {slides.length}
        </div>

        <div className="flex items-center gap-1.5">
          {slides.map((_, i) => (
            <div
              key={i}
              onClick={() => setCurrentSlide(i)}
              className={`h-1.5 rounded-full cursor-pointer transition-all ${
                i === currentSlide ? 'w-6 bg-[var(--accent)]' : 'w-2 bg-[var(--border-strong)] hover:bg-[var(--text-muted)]'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
