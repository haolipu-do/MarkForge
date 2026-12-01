/**
 * @file src/components/PublishModal.tsx
 * @description 出版与分发中心弹窗：支持微信公众号/知乎内联富文本一键排版复制（含外链转脚注）与 3:4/1:1 社交知识卡片长图生成
 * @module 模态弹窗模块
 */
import React, { useState, useEffect, useMemo } from 'react';
import { Copy, Check, Image as ImageIcon, Sparkles, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';
import { renderMarkdownForExport, getDocumentBaseHref } from '../utils/exportRenderer';
import { splitMarkdownSlides } from './SlideViewer';
import {
  PUBLISH_THEMES,
  PublishThemeId,
  buildKnowledgeCardBodyHtml,
  formatHtmlForPublish,
} from '../utils/richPublishFormatter';

interface PublishModalProps {
  isOpen: boolean;
  onClose: () => void;
  markdown: string;
  docTitle: string;
  docPath?: string;
  initialTab?: 'rich' | 'cards';
}

export const PublishModal: React.FC<PublishModalProps> = ({
  isOpen,
  onClose,
  markdown,
  docTitle,
  docPath,
  initialTab = 'rich',
}) => {
  const [activeTab, setActiveTab] = useState<'rich' | 'cards'>(initialTab);
  const [themeId, setThemeId] = useState<PublishThemeId>('wechat-classic');
  const [convertLinksToFootnotes, setConvertLinksToFootnotes] = useState(true);
  const [renderedBodyHtml, setRenderedBodyHtml] = useState('');
  const [copied, setCopied] = useState(false);

  // Knowledge card options
  const [cardRatio, setCardRatio] = useState<'3:4' | '1:1'>('3:4');
  const [cardAuthor, setCardAuthor] = useState('MarkForge 墨拓笔记');
  const [cardIndex, setCardIndex] = useState(0);
  const [cardInlineHtmls, setCardInlineHtmls] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [exportTip, setExportTip] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setCopied(false);
      setExportTip(null);
    }
  }, [isOpen, initialTab]);

  // Render full document HTML for WeChat / Zhihu tab
  useEffect(() => {
    if (!isOpen || activeTab !== 'rich') return;
    let cancelled = false;
    renderMarkdownForExport(markdown, 'light').then((html) => {
      if (!cancelled) setRenderedBodyHtml(html);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, markdown]);

  const publishResult = useMemo(() => {
    return formatHtmlForPublish(renderedBodyHtml, themeId, { convertLinksToFootnotes });
  }, [renderedBodyHtml, themeId, convertLinksToFootnotes]);

  // Render slides for Knowledge Cards tab
  const cardSlides = useMemo(() => splitMarkdownSlides(markdown), [markdown]);

  useEffect(() => {
    setCardIndex(prev => Math.min(prev, Math.max(0, cardSlides.length - 1)));
  }, [cardSlides.length]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'cards') return;
    let cancelled = false;
    (async () => {
      const results: string[] = [];
      for (const slideMd of cardSlides) {
        const rawHtml = await renderMarkdownForExport(slideMd, 'light');
        const styled = formatHtmlForPublish(rawHtml, themeId, { convertLinksToFootnotes: false });
        results.push(styled.html);
      }
      if (!cancelled) setCardInlineHtmls(results);
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, cardSlides, themeId]);

  const activeCardWrapperHtml = useMemo(() => {
    const inner = cardInlineHtmls[cardIndex] || '';
    return buildKnowledgeCardBodyHtml(inner, {
      themeId,
      ratio: cardRatio,
      index: cardIndex,
      total: cardSlides.length,
      author: cardAuthor,
      docTitle,
    });
  }, [cardInlineHtmls, cardIndex, themeId, cardRatio, cardSlides.length, cardAuthor, docTitle]);

  const handleCopyRichHtml = async () => {
    try {
      if (window.electronAPI?.copyRichText) {
        await window.electronAPI.copyRichText(publishResult.html, publishResult.plainText);
      } else {
        await navigator.clipboard.writeText(publishResult.html);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy rich text failed:', err);
    }
  };

  const handleExportCurrentCard = async () => {
    if (!window.electronAPI?.exportImage) return;
    setIsExporting(true);
    setExportTip(null);
    try {
      const outPath = await window.electronAPI.exportImage(`${docTitle}-card-${cardIndex + 1}`, {
        htmlContent: activeCardWrapperHtml,
        theme: 'light',
        baseHref: getDocumentBaseHref(docPath),
        width: 620,
      });
      if (outPath) setExportTip(`已导出卡片至：${outPath}`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAllCards = async () => {
    if (!window.electronAPI?.exportCards || cardInlineHtmls.length === 0) return;
    setIsExporting(true);
    setExportTip(null);
    try {
      const allCards = cardInlineHtmls.map((inner, idx) =>
        buildKnowledgeCardBodyHtml(inner, {
          themeId,
          ratio: cardRatio,
          index: idx,
          total: cardInlineHtmls.length,
          author: cardAuthor,
          docTitle,
        })
      );
      const saved = await window.electronAPI.exportCards(docTitle, allCards, {
        theme: 'light',
        baseHref: getDocumentBaseHref(docPath),
        width: 620,
      });
      if (saved && saved.length > 0) {
        setExportTip(`成功批量导出 ${saved.length} 张 PNG 知识卡片！`);
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="内容出版与分发中心" maxWidthClass="max-w-5xl" className="h-[84vh] rounded-xl">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-heading)]">所写即所发 · 内容排版与卡片分发中心</h2>
            <p className="text-[11px] text-[var(--text-muted)]">全内联 CSS 样式一键粘贴进微信公众号 / 知乎，或生成社交知识卡片组图</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('rich')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                activeTab === 'rich' ? 'bg-sky-500 text-white font-medium' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              公众号 / 知乎排版
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('cards')}
              className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                activeTab === 'cards' ? 'bg-sky-500 text-white font-medium' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              知识卡片生成 ({cardSlides.length})
            </button>
          </div>
          <CloseButton onClick={onClose} />
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Controls */}
        <div className="w-64 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-4 flex flex-col justify-between shrink-0 overflow-y-auto">
          <div className="space-y-4">
            <div>
              <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase mb-2">排版视觉主题</div>
              <div className="space-y-1.5">
                {PUBLISH_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer ${
                      themeId === t.id
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-heading)]">{t.name}</span>
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: t.accent }} />
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{t.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {activeTab === 'rich' ? (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <label className="flex items-center justify-between text-xs text-[var(--text-primary)] cursor-pointer">
                  <span>外链自动转文末脚注</span>
                  <input
                    type="checkbox"
                    checked={convertLinksToFootnotes}
                    onChange={(e) => setConvertLinksToFootnotes(e.target.checked)}
                    className="accent-sky-500"
                  />
                </label>
                <p className="text-[10px] text-[var(--text-muted)] leading-relaxed">
                  微信公众号不支持正文外链，开启后自动在文末生成带编号「参考链接」清单（当前检测 {publishResult.footnoteCount} 条外链）。
                </p>
              </div>
            ) : (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-3">
                <div>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1.5">卡片比例</div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {(['3:4', '1:1'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setCardRatio(r)}
                        className={`py-1.5 rounded-lg border font-mono cursor-pointer ${
                          cardRatio === r
                            ? 'border-sky-500 bg-sky-500/15 text-sky-400 font-semibold'
                            : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {r} {r === '3:4' ? '竖卡' : '方卡'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1">底部署名 / 水印</div>
                  <input
                    type="text"
                    value={cardAuthor}
                    onChange={(e) => setCardAuthor(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-sky-500"
                  />
                </div>
                <p className="text-[10px] text-[var(--text-muted)]">使用 `---` 即可将长文档自动拆分为多张知识卡片。</p>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2">
            {activeTab === 'rich' ? (
              <button
                type="button"
                onClick={handleCopyRichHtml}
                className="w-full py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow cursor-pointer transition-colors"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? '已复制富文本！去粘贴吧' : '一键复制（公众号/知乎）'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportCurrentCard}
                  className="w-full py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>导出当前卡片 (PNG)</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting || cardInlineHtmls.length <= 1}
                  onClick={handleExportAllCards}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>批量导出全部 ({cardSlides.length} 张)</span>
                </button>
              </>
            )}
            {exportTip && <div className="text-[10px] text-emerald-400 break-all">{exportTip}</div>}
          </div>
        </div>

        {/* Right Live Preview */}
        <div className="flex-1 bg-zinc-200/70 dark:bg-zinc-950/70 overflow-y-auto p-6 flex flex-col items-center">
          {activeTab === 'rich' ? (
            <div className="w-full max-w-[700px] bg-white rounded-xl shadow-xl border border-zinc-200 p-8">
              <div dangerouslySetInnerHTML={{ __html: publishResult.html }} />
            </div>
          ) : (
            <div className="w-full max-w-[540px] flex flex-col items-center gap-4">
              <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <button
                  type="button"
                  disabled={cardIndex === 0}
                  onClick={() => setCardIndex(i => Math.max(0, i - 1))}
                  className="p-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono font-semibold">
                  第 {cardIndex + 1} / {cardSlides.length} 张
                </span>
                <button
                  type="button"
                  disabled={cardIndex >= cardSlides.length - 1}
                  onClick={() => setCardIndex(i => Math.min(cardSlides.length - 1, i + 1))}
                  className="p-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="w-full shadow-2xl rounded-2xl overflow-hidden">
                <div dangerouslySetInnerHTML={{ __html: activeCardWrapperHtml }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
