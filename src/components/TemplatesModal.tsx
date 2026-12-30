/**
 * @file src/components/TemplatesModal.tsx
 * @description 笔记模板选择与创建弹窗：内置常用模板 + 自动加载工作区 .markforge/templates/*.md，支持动态变量实时预览
 * @module 模态弹窗模块
 */
import React, { useEffect, useMemo, useState } from 'react';
import { FilePlus2, Sparkles } from 'lucide-react';
import { Modal } from './ui/Modal';
import { CloseButton } from './ui/CloseButton';
import {
  BUILTIN_NOTE_TEMPLATES,
  renderTemplateContent,
  type NoteTemplate,
} from '../utils/noteTemplates';

interface TemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  folderPath: string | null;
  onCreateFromTemplate: (fileName: string, renderedContent: string) => void;
}

export const TemplatesModal: React.FC<TemplatesModalProps> = ({
  isOpen,
  onClose,
  folderPath,
  onCreateFromTemplate,
}) => {
  const [workspaceTemplates, setWorkspaceTemplates] = useState<NoteTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<string>(BUILTIN_NOTE_TEMPLATES[0].id);
  const [title, setTitle] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTitle('');
    if (folderPath && window.electronAPI?.listTemplates) {
      window.electronAPI
        .listTemplates(folderPath)
        .then((items) => {
          setWorkspaceTemplates(
            (items || []).map((t) => ({
              id: `ws-${t.path}`,
              name: t.name,
              description: `工作区模板 (${t.fileName})`,
              category: '工作区' as const,
              defaultFileName: t.fileName,
              content: t.content,
            }))
          );
        })
        .catch(() => setWorkspaceTemplates([]));
    } else {
      setWorkspaceTemplates([]);
    }
  }, [isOpen, folderPath]);

  const allTemplates = useMemo(
    () => [...workspaceTemplates, ...BUILTIN_NOTE_TEMPLATES],
    [workspaceTemplates]
  );

  useEffect(() => {
    if (isOpen && allTemplates.length > 0 && !allTemplates.some(t => t.id === selectedId)) {
      setSelectedId(allTemplates[0].id);
    }
  }, [isOpen, allTemplates, selectedId]);

  const selected = useMemo(
    () => allTemplates.find(t => t.id === selectedId) || allTemplates[0],
    [allTemplates, selectedId]
  );

  const effectiveTitle = title.trim() || selected?.name.replace(/\s*\(.*\)\s*$/, '') || '新笔记';
  const renderedPreview = useMemo(
    () => (selected ? renderTemplateContent(selected.content, effectiveTitle) : ''),
    [selected, effectiveTitle]
  );

  const handleConfirm = () => {
    if (!selected) return;
    const rawName = title.trim()
      ? `${title.trim().replace(/\.md$/i, '')}.md`
      : renderTemplateContent(selected.defaultFileName, effectiveTitle);
    const safeName = rawName.replace(/[\\/:*?"<>|]/g, '-');
    onCreateFromTemplate(safeName, renderedPreview);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="从模板新建笔记" maxWidthClass="max-w-3xl" className="rounded-xl">
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-heading)]">从模板新建笔记</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              支持变量 <code className="text-sky-400">{'{{title}}'}</code>、<code className="text-sky-400">{'{{date}}'}</code>、<code className="text-sky-400">{'{{time}}'}</code>；可在工作区 <code className="text-sky-400">.markforge/templates/</code> 添加自定义模板
            </p>
          </div>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] h-[400px]">
        <div className="border-r border-[var(--border-subtle)] overflow-y-auto p-2 space-y-1 bg-[var(--bg-sidebar)]">
          {allTemplates.map((tpl) => {
            const active = tpl.id === selected?.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/35'
                    : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold truncate">{tpl.name}</span>
                  <span className="text-[9px] px-1 py-px rounded bg-[var(--bg-hover)] text-[var(--text-muted)] shrink-0">
                    {tpl.category}
                  </span>
                </div>
                <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">{tpl.description}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col p-4 gap-3 min-h-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirm();
              }}
              placeholder="输入新笔记标题（留空将使用默认文件名）"
              className="flex-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-sky-500 rounded-lg px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleConfirm}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--accent-btn)] hover:bg-[var(--accent-btn-hover)] text-white text-xs font-medium cursor-pointer shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>创建</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-y-auto p-3">
            <pre className="text-[11px] font-mono text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
              {renderedPreview}
            </pre>
          </div>
        </div>
      </div>
    </Modal>
  );
};
