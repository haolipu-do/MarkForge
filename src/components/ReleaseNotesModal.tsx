/**
 * @file src/components/ReleaseNotesModal.tsx
 * @description 版本更新日志模态框，采用左侧版本时间轴导航 + 右侧筛选与正文分区布局，并通过 GPU 图层隔离与记忆化提升滚动渲染流畅度
 * @module 模态弹窗模块
 */
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Sparkles, Check, Copy, Flame, Wrench, Zap, Tag, Calendar, ChevronRight, History } from 'lucide-react';
import { CHANGELOG_DATA, ReleaseVersion, ReleaseFeature } from '../data/changelog';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';

interface ReleaseNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type FilterType = 'all' | 'feature' | 'fix' | 'perf';

/**
 * 渲染单条更新分类徽章
 */
const FeatureTypeBadge: React.FC<{ type: ReleaseFeature['type']; category: string }> = React.memo(
  ({ type, category }) => {
    switch (type) {
      case 'feature':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-500/15 text-sky-500 dark:text-sky-400 border border-sky-500/30 flex items-center gap-1 shrink-0">
            <Flame className="w-2.5 h-2.5" /> {category}
          </span>
        );
      case 'fix':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-500/15 text-rose-500 dark:text-rose-400 border border-rose-500/30 flex items-center gap-1 shrink-0">
            <Wrench className="w-2.5 h-2.5" /> {category}
          </span>
        );
      case 'perf':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1 shrink-0">
            <Zap className="w-2.5 h-2.5" /> {category}
          </span>
        );
    }
  }
);

/**
 * 更新日志主体（拆分为内部纯视图组件，弹窗关闭时零 DOM 与计算开销）
 */
const ReleaseNotesContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [selectedVersion, setSelectedVersion] = useState<string>(CHANGELOG_DATA[0]?.version || 'v1.0.0');
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [copied, setCopied] = useState(false);
  const detailScrollRef = useRef<HTMLDivElement>(null);

  const currentRelease: ReleaseVersion = useMemo(
    () => CHANGELOG_DATA.find(r => r.version === selectedVersion) || CHANGELOG_DATA[0],
    [selectedVersion]
  );

  const typeCounts = useMemo(() => {
    const counts = { all: currentRelease.features.length, feature: 0, fix: 0, perf: 0 };
    for (const f of currentRelease.features) {
      counts[f.type]++;
    }
    return counts;
  }, [currentRelease]);

  const filteredFeatures = useMemo(
    () =>
      activeFilter === 'all'
        ? currentRelease.features
        : currentRelease.features.filter(f => f.type === activeFilter),
    [currentRelease, activeFilter]
  );

  useEffect(() => {
    if (detailScrollRef.current) {
      detailScrollRef.current.scrollTop = 0;
    }
  }, [selectedVersion, activeFilter]);

  const handleSelectVersion = useCallback((ver: string) => {
    setSelectedVersion(ver);
    setActiveFilter('all');
  }, []);

  const handleCopyChangelog = useCallback(() => {
    const text = [
      `# MarkForge ${currentRelease.version} 更新日志 (${currentRelease.date})`,
      `${currentRelease.title} · ${currentRelease.slogan}\n`,
      `## 核心里程碑亮点`,
      currentRelease.highlights.map(h => `- ${h}`).join('\n'),
      `\n## 版本功能明细`,
      currentRelease.features.map(item => `### [${item.category}] ${item.title}\n${item.desc}`).join('\n\n'),
    ].join('\n');

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [currentRelease]);

  const filterOptions: Array<{ id: FilterType; label: string; count: number }> = [
    { id: 'all', label: '全部', count: typeCounts.all },
    { id: 'feature', label: '新功能', count: typeCounts.feature },
    { id: 'fix', label: '问题修复', count: typeCounts.fix },
    { id: 'perf', label: '体验优化', count: typeCounts.perf },
  ];

  return (
    <>
      {/* 顶部标题横幅 */}
      <div className="relative bg-gradient-to-r from-sky-600/15 via-indigo-500/10 to-transparent px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
        <CloseButton onClick={onClose} className="absolute top-3.5 right-4" />

        <div className="flex items-center justify-between pr-9">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 via-sky-500 to-blue-600 flex items-center justify-center text-white shadow-md shrink-0">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-heading)] flex items-center gap-2">
                <span>MarkForge 更新日志</span>
                {currentRelease.isLatest ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                    <Tag className="w-2.5 h-2.5" /> 最新发版
                  </span>
                ) : (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-hover)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
                    历史归档
                  </span>
                )}
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                记录每一次发版与功能演进 · 保障稳定、快速与极致创作体验
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyChangelog}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-hover)] hover:bg-[var(--border-subtle)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
            title="复制当前版本 Markdown 格式更新日志"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
            )}
            <span>{copied ? '已复制' : '复制日志'}</span>
          </button>
        </div>
      </div>

      {/* 左右分栏主体：左侧美观时间轴版本导航 + 右侧更新内容 */}
      <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
        {/* 左侧版本历史导航栏 */}
        <aside
          className="w-full sm:w-[216px] shrink-0 border-b sm:border-b-0 sm:border-r border-[var(--border-subtle)] bg-[var(--status-bar-bg)] flex flex-col min-h-0 select-none"
          style={{ contain: 'layout style paint' }}
        >
          <div className="hidden sm:flex items-center justify-between px-4 py-2.5 border-b border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-muted)] tracking-wide shrink-0">
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
              <span>版本历史</span>
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-hover)] text-[var(--text-secondary)]">
              {CHANGELOG_DATA.length} 个版本
            </span>
          </div>

          {/* 桌面端纵向时间轴列表 / 窄屏横向滚动条 */}
          <nav className="flex sm:flex-col gap-1.5 sm:gap-1 p-2.5 overflow-x-auto sm:overflow-x-hidden sm:overflow-y-auto flex-1">
            {CHANGELOG_DATA.map((rel, index) => {
              const isSelected = rel.version === selectedVersion;
              const isLast = index === CHANGELOG_DATA.length - 1;
              return (
                <button
                  key={rel.version}
                  type="button"
                  onClick={() => handleSelectVersion(rel.version)}
                  className={`group relative flex items-start gap-2.5 px-3 py-2 sm:py-2.5 rounded-xl text-left transition-colors cursor-pointer shrink-0 border ${
                    isSelected
                      ? 'bg-sky-500/12 border-sky-500/45 shadow-sm'
                      : 'border-transparent hover:bg-[var(--bg-hover)]/80 hover:border-[var(--border-subtle)]'
                  }`}
                >
                  {/* 纵向时间轴连线与圆点指示器 */}
                  <div className="hidden sm:flex flex-col items-center pt-1 shrink-0 self-stretch">
                    <span
                      className={`w-2.5 h-2.5 rounded-full border-2 transition-colors ${
                        isSelected
                          ? 'bg-sky-400 border-sky-200 dark:border-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.65)]'
                          : rel.isLatest
                            ? 'bg-emerald-400 border-emerald-500/40'
                            : 'bg-[var(--bg-header)] border-[var(--border-strong)] group-hover:border-sky-400/60'
                      }`}
                    />
                    {!isLast && (
                      <span className="w-px flex-1 mt-1.5 -mb-3 bg-[var(--border-subtle)]" />
                    )}
                  </div>

                  {/* 版本号、最新标记与发布日期 */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`font-mono text-xs font-bold tracking-tight ${
                          isSelected
                            ? 'text-sky-600 dark:text-sky-300'
                            : 'text-[var(--text-primary)] group-hover:text-[var(--text-heading)]'
                        }`}
                      >
                        {rel.version}
                      </span>
                      {rel.isLatest && (
                        <span
                          className={`px-1.5 py-px rounded text-[9px] font-semibold leading-tight shrink-0 ${
                            isSelected
                              ? 'bg-emerald-500/20 text-emerald-500 dark:text-emerald-300 border border-emerald-500/35'
                              : 'bg-emerald-500/10 text-emerald-500 dark:text-emerald-400'
                          }`}
                        >
                          最新
                        </span>
                      )}
                    </div>

                    <div className="hidden sm:flex items-center justify-between gap-1 mt-1 text-[10.5px] text-[var(--text-muted)] font-mono">
                      <span>{rel.date}</span>
                      <span className="opacity-75">{rel.features.length} 项</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* 右侧版本详情主视口 */}
        <div className="flex-1 min-w-0 flex flex-col min-h-0">
          {/* 类型筛选与发布日期工具栏 */}
          <div className="px-5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs bg-[var(--bg-header)] shrink-0 select-none">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {filterOptions.map(f => {
                const isActive = activeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveFilter(f.id)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] transition-colors cursor-pointer shrink-0 border ${
                      isActive
                        ? 'bg-sky-500/12 text-sky-600 dark:text-sky-300 font-semibold border-sky-500/35'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span className="text-[10px] font-mono opacity-70">{f.count}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden md:flex items-center gap-1.5 text-[var(--text-muted)] text-[11px] font-mono shrink-0">
              <Calendar className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
              <span>{currentRelease.date}</span>
            </div>
          </div>

          {/* 独立 GPU 隔离的可滚动日志正文 */}
          <div
            ref={detailScrollRef}
            className="p-5 overflow-y-auto space-y-4 text-xs flex-1 min-h-0"
            style={{ contain: 'layout style paint' }}
          >
            {/* 当前版本总览卡片 */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-sky-500/10 via-indigo-500/8 to-transparent border border-sky-500/25 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-bold text-sm text-[var(--text-heading)] leading-snug">
                  <span className="font-mono mr-2">{currentRelease.version}</span>
                  <span className="text-xs text-sky-500 dark:text-sky-400 font-semibold">
                    {currentRelease.title}
                  </span>
                </h3>
                <span className="text-[11px] text-[var(--text-muted)] font-mono shrink-0 pt-0.5">
                  {currentRelease.date}
                </span>
              </div>
              <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed">
                {currentRelease.slogan}
              </p>

              {currentRelease.highlights.length > 0 && (
                <div className="pt-2.5 border-t border-sky-500/20 mt-2 space-y-1.5">
                  <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>核心更新要点</span>
                  </div>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1.5 pt-0.5">
                    {currentRelease.highlights.map((hl, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-[var(--text-primary)] text-[11.5px]">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 dark:bg-sky-400 mt-1.5 shrink-0" />
                        <span className="leading-relaxed">{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* 功能更新明细列表 */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                版本功能清单（{filteredFeatures.length} 项）
              </div>

              {filteredFeatures.length === 0 ? (
                <div className="py-10 text-center text-[var(--text-muted)] rounded-xl border border-dashed border-[var(--border-subtle)]">
                  该分类下暂无更新记录
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {filteredFeatures.map((item, idx) => (
                    <div
                      key={`${currentRelease.version}-${idx}`}
                      className="p-3.5 rounded-xl bg-[var(--bg-editor)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-semibold text-[var(--text-heading)] text-[12px] flex items-center gap-1.5">
                          <ChevronRight className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
                          <span>{item.title}</span>
                        </h4>
                        <FeatureTypeBadge type={item.type} category={item.category} />
                      </div>
                      <p className="text-[11.5px] text-[var(--text-muted)] leading-relaxed pl-5">
                        {item.desc}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 底部确认栏 */}
      <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--status-bar-bg)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>MarkForge · 每次构建均严格遵循语义化版本发布规范</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-medium text-xs transition-colors shadow-sm cursor-pointer"
        >
          确定
        </button>
      </div>
    </>
  );
};

export const ReleaseNotesModal: React.FC<ReleaseNotesModalProps> = ({ isOpen, onClose }) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="MarkForge 更新日志"
      maxWidthClass="max-w-4xl"
      className="h-[82vh] max-h-[760px]"
    >
      {isOpen ? <ReleaseNotesContent onClose={onClose} /> : null}
    </Modal>
  );
};
