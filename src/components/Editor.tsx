/**
 * @file src/components/Editor.tsx
 * @description 基于 Vditor 封装的核心 Markdown 编辑器，负责多视图模式（IR/WYSIWYG/源码/分屏）、工具栏增强与交互编排
 * @module 核心编辑器模块
 */
import React, { useEffect, useRef, useState, useCallback } from 'react';
import Vditor from 'vditor';
import { TableGridPicker } from './TableGridPicker';
import { TableToolbarPopover } from './TableToolbarPopover';
import { ContextMenu } from './ContextMenu';
import { EditorFindBar } from './EditorFindBar';
import {
  SlashInsertMenu,
  SlashCommandPopover,
  filterSlashItems,
  type SlashItem,
} from './editor/SlashInsertMenu';
import { CodeLangPickerPopover, CodeLangPickerState } from './editor/CodeLangPickerPopover';
import { LinkHoverTooltip, HoverLinkTooltipState } from './editor/LinkHoverTooltip';
import { TableQuickPill } from './editor/TableQuickPill';
import { TableColumnResizeOverlay } from './editor/TableColumnResizeOverlay';
import { TableHorizontalScrollOverlay } from './editor/TableHorizontalScrollOverlay';
import { EditorVerticalScrollOverlay } from './editor/EditorVerticalScrollOverlay';
import { ImageResizeOverlay } from './editor/ImageResizeOverlay';
import { WikiLinkAutocomplete, flattenMarkdownNotes } from './editor/WikiLinkAutocomplete';
import { useCodeBlockSync } from '../hooks/editor/useCodeBlockSync';
import { useFocusAndTypewriter } from '../hooks/editor/useFocusAndTypewriter';
import { useEditorFindReplace } from '../hooks/editor/useEditorFindReplace';
import { extractLinkInfo, scrollToHeadingByAnchor, openExternalLink } from '../utils/linkUtils';
import { dispatchTableAction, dispatchContextMenuCommand, dispatchFormatAction } from '../utils/editorCommandDispatcher';
import { analyzeMarkdownContent, type MarkdownHeading } from '../utils/markdownStats';
import { applyImageSizesInContainer, formatAltWithSize, parseImageSizeFromAlt } from '../utils/imageResize';
import {
  applyTableColumnWidthsInContainer,
  applyWidthsToTableElement,
  findPrecedingTableColsMeta,
} from '../utils/tableColumnResize';
import { resolveWikiTarget } from '../utils/wikiLinks';
import type { FileItem } from '../types/electron';
import {
  DEFAULT_THEME_STYLE,
  getHljsStyleForTheme,
  type ThemeStyleId,
} from '../constants/themes';
import {
  TableContext,
  getTableContext,
  handleTableTab,
} from '../utils/tableOperations';

export type EditorMode = 'ir' | 'wysiwyg' | 'source' | 'split';

interface EditorProps {
  value: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
  themeStyle?: ThemeStyleId;
  initialScrollTop?: number;
  onScrollChange?: (scrollTop: number) => void;
  onStatsChange?: (stats: { words: number; chars: number; readTime: number }) => void;
  onHeadingsChange?: (headings: MarkdownHeading[]) => void;
  isTypewriterMode?: boolean;
  isFocusMode?: boolean;
  editorMode?: EditorMode;
  onEditorModeChange?: (mode: EditorMode) => void;
  documentPath?: string;
  workspacePath?: string | null;
  onPreviewImage?: (imagePath: string) => void;
  fileTree?: FileItem[];
  onOpenWikiNote?: (filePath: string) => void;
  isActive?: boolean;
}

const TOOLBAR_TOOLTIPS: Record<string, string> = {
  'headings': '标题 (Ctrl+1~6)',
  'bold': '粗体 (Ctrl+B)',
  'italic': '斜体 (Ctrl+I)',
  'strike': '删除线 (Alt+Shift+5)',
  'link': '插入超链接 (Ctrl+K)',
  'list': '无序列表 (Ctrl+Shift+])',
  'ordered-list': '有序列表 (Ctrl+Shift+[)',
  'check': '任务清单 (Ctrl+Shift+X)',
  'outdent': '减少缩进 (Shift+Tab)',
  'indent': '增加缩进 (Tab)',
  'quote': '引用段落 (Ctrl+Shift+Q)',
  'line': '插入分割线 (---)',
  'code': '插入代码块 (Ctrl+Shift+K)',
  'inline-code': '行内代码',
  'table': '插入表格 / 表格工具箱 (Ctrl+T)',
  'undo': '撤销操作 (Ctrl+Z)',
  'redo': '重做操作 (Ctrl+Y)',
  'edit-mode': '视图模式 (即时渲染 / 所见即所得 / 源码模式 Ctrl+/)',
};

/**
 * 同步更新 WYSIWYG 代码块的语言类名、预览 DOM、浮动输入值与高亮重绘状态
 */
function updateWysiwygCodeBlockDomLang(
  editorContainer: HTMLElement | null,
  blockEl: HTMLElement | null,
  cleanLang: string,
  langInput?: HTMLInputElement | null,
  moveFocusToCode = false
): boolean {
  if (!editorContainer || !blockEl || !editorContainer.contains(blockEl)) {
    return false;
  }

  const preEl = blockEl.querySelector('pre.vditor-wysiwyg__pre') as HTMLElement | null;
  const previewEl = blockEl.querySelector('pre.vditor-wysiwyg__preview') as HTMLElement | null;
  const preCodeEl = (preEl?.querySelector('code') || blockEl.querySelector('code')) as HTMLElement | null;

  if (preCodeEl) {
    preCodeEl.className = 'language-' + cleanLang;
  }
  blockEl.setAttribute('data-code-lang', cleanLang);

  if (previewEl && preEl) {
    previewEl.innerHTML = preEl.innerHTML;
  }
  blockEl.querySelectorAll('code').forEach((c) => {
    c.className = 'language-' + cleanLang;
  });

  if (langInput) {
    langInput.value = cleanLang;
  }

  if (preCodeEl) {
    preCodeEl.dispatchEvent(new Event('input', { bubbles: true }));
  }

  if (moveFocusToCode) {
    langInput?.blur();
    if (preCodeEl) {
      try {
        (preCodeEl.closest('[contenteditable="true"]') as HTMLElement | null)?.focus({ preventScroll: true });
        if (!preCodeEl.firstChild) {
          preCodeEl.appendChild(document.createTextNode(''));
        }
        const range = document.createRange();
        range.selectNodeContents(preCodeEl);
        range.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch {
        // 忽略选区定位异常
      }
    }
  }
  return true;
}

export const Editor: React.FC<EditorProps> = ({
  value,
  onChange,
  theme,
  themeStyle = DEFAULT_THEME_STYLE,
  initialScrollTop,
  onScrollChange,
  onStatsChange,
  onHeadingsChange,
  isTypewriterMode,
  isFocusMode,
  editorMode = 'wysiwyg',
  onEditorModeChange,
  documentPath,
  workspacePath,
  onPreviewImage,
  fileTree = [],
  onOpenWikiNote,
  isActive = true,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const vditorInstance = useRef<Vditor | null>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const [isReady, setIsReady] = useState(false);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [codeLangPicker, setCodeLangPicker] = useState<CodeLangPickerState>({
    isOpen: false,
    anchorRect: { left: 0, top: 0, right: 0, bottom: 0 },
    currentLang: 'text',
    blockEl: null,
  });
  const [selectedImageEl, setSelectedImageEl] = useState<HTMLImageElement | null>(null);
  const [wikiMenu, setWikiMenu] = useState<{
    isOpen: boolean;
    position: { top: number; left: number } | null;
    query: string;
    activeIndex: number;
  }>({ isOpen: false, position: null, query: '', activeIndex: 0 });
  const wikiMenuRef = useRef(wikiMenu);
  wikiMenuRef.current = wikiMenu;
  const [slashCmdMenu, setSlashCmdMenu] = useState<{
    isOpen: boolean;
    position: { top: number; left: number } | null;
    query: string;
    activeIndex: number;
  }>({ isOpen: false, position: null, query: '', activeIndex: 0 });
  const slashCmdMenuRef = useRef(slashCmdMenu);
  slashCmdMenuRef.current = slashCmdMenu;
  const isInternalChange = useRef(false);
  const lastEmittedValueRef = useRef<string | null>(null);
  const tableCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tableStatsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMountedValueRef = useRef<string>(value || '');
  const currentModeRef = useRef<EditorMode>(editorMode);
  const lastRichModeRef = useRef<'ir' | 'wysiwyg'>(editorMode === 'ir' ? 'ir' : 'wysiwyg');
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const savedScrollTopRef = useRef<number | null>(null);
  const lastAnalysisRef = useRef<{
    stats: { words: number; chars: number; readTime: number };
    headings: MarkdownHeading[];
  } | null>(null);
  const deferredSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deferredStatsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onStatsChangeRef = useRef(onStatsChange);
  const onHeadingsChangeRef = useRef(onHeadingsChange);
  onStatsChangeRef.current = onStatsChange;
  onHeadingsChangeRef.current = onHeadingsChange;
  const docPathRef = useRef(documentPath);
  const workspacePathRef = useRef(workspacePath);
  const onChangeRef = useRef(onChange);
  const onPreviewImageRef = useRef(onPreviewImage);
  const fileTreeRef = useRef(fileTree);
  const onOpenWikiNoteRef = useRef(onOpenWikiNote);
  docPathRef.current = documentPath;
  workspacePathRef.current = workspacePath;
  onChangeRef.current = onChange;
  onPreviewImageRef.current = onPreviewImage;
  fileTreeRef.current = fileTree;
  onOpenWikiNoteRef.current = onOpenWikiNote;

  const resolveImageSrcForDesktop = useCallback((src: string): string => {
    if (!src) return src;
    if (src.startsWith('mf-asset://')) {
      try {
        return new URL(src).searchParams.get('path') || src;
      } catch {
        return src;
      }
    }
    if (/^(https?:|data:|file:)/i.test(src)) return src;
    const baseDir = docPathRef.current
      ? docPathRef.current.replace(/[/\\][^/\\]+$/, '')
      : workspacePathRef.current || '';
    if (!baseDir) return src;
    const cleanRel = src.replace(/^\.[\\/]/, '').replace(/\//g, '\\');
    return `${baseDir.replace(/[/\\]+$/, '')}\\${cleanRel}`;
  }, []);

  const getActiveEditorReset = useCallback((): HTMLElement | null => {
    const container = editorRef.current;
    if (!container) return null;
    const ir = container.querySelector<HTMLElement>('.vditor-ir .vditor-reset');
    if (ir && ir.clientHeight > 0) return ir;
    const sv = container.querySelector<HTMLElement>('.vditor-sv');
    if (sv && sv.clientHeight > 0) return sv;
    return Array.from(container.querySelectorAll<HTMLElement>('.vditor-reset')).find(el => el.clientHeight > 0) || null;
  }, []);

  const {
    findBarState,
    openFindBar,
    closeFindBar,
    handleReplaceAllInEditor,
    handleSyncAfterReplace,
  } = useEditorFindReplace(vditorInstance, getActiveEditorReset, onChange);

  // 表格交互与快捷工具栏状态
  const [showGridPicker, setShowGridPicker] = useState(false);
  const [showTablePopover, setShowTablePopover] = useState(false);
  const [activeBlockOwner, setActiveBlockOwner] = useState<HTMLElement | null>(null);
  const [isBlockInViewport, setIsBlockInViewport] = useState(true);
  const [isBlockTopClipped, setIsBlockTopClipped] = useState(false);
  const [tableContext, setTableContext] = useState<TableContext>({
    inTable: false,
    table: null,
    thead: null,
    tbody: null,
    tr: null,
    cell: null,
    rowIndex: -1,
    bodyRowIndex: -1,
    colIndex: -1,
    isHeader: false,
    totalRows: 0,
    totalCols: 0,
    currentAlign: '',
  });
  const [tableAnchorPos, setTableAnchorPos] = useState<{ top: number; left: number } | null>(null);

  // 自定义右键上下文菜单状态
  const [contextMenu, setContextMenu] = useState<{
    isOpen: boolean;
    x: number;
    y: number;
    selectedText: string;
    hasSelection: boolean;
    isInTable: boolean;
    tableContext: TableContext | null;
    targetLink: { href: string; text: string; isInternal?: boolean } | null;
    targetImage: { src: string; alt: string } | null;
  } | null>(null);

  const [hoverLinkTooltip, setHoverLinkTooltip] = useState<HoverLinkTooltipState | null>(null);

  const getTableAnchorPos = useCallback(() => {
    const tableBtn = editorRef.current?.querySelector('.vditor-toolbar button[data-type="table"]') as HTMLElement;
    if (tableBtn) {
      const rect = tableBtn.getBoundingClientRect();
      const left = Math.min(window.innerWidth - 340, Math.max(10, rect.left - 100));
      return { top: rect.bottom + 6, left };
    }
    return { top: 86, left: Math.min(window.innerWidth - 340, 300) };
  }, []);

  const analyzeContent = useCallback((text: string) => {
    const { stats, headings } = analyzeMarkdownContent(text);
    lastAnalysisRef.current = { stats, headings };
    if (isActiveRef.current) {
      onStatsChangeRef.current?.(stats);
      onHeadingsChangeRef.current?.(headings);
    }
  }, []);

  /**
   * 大文档（>50K 字符）交互操作后延后执行全量 vditor.getValue() 与统计分析，
   * 避免点击标题/改语言标签/缩放图片等操作同步序列化整棵 DOM 树造成帧冻结
   */
  const scheduleDeferredFullSync = useCallback((addUndo = false) => {
    const isHuge = (lastMountedValueRef.current?.length || 0) > 50000 || (lastEmittedValueRef.current?.length || 0) > 50000;
    const run = () => {
      const vd = vditorInstance.current;
      if (!vd) return;
      const val = vd.getValue();
      lastEmittedValueRef.current = val;
      onChangeRef.current(val);
      const internalVd = (vd as any)?.vditor;
      if (addUndo && internalVd?.undo) {
        internalVd.undo.addToUndoStack(internalVd);
      }
      if (deferredStatsTimerRef.current) clearTimeout(deferredStatsTimerRef.current);
      if (isHuge) {
        deferredStatsTimerRef.current = setTimeout(() => {
          deferredStatsTimerRef.current = null;
          analyzeContent(val);
        }, 350);
      } else {
        analyzeContent(val);
      }
    };

    if (deferredSyncTimerRef.current) clearTimeout(deferredSyncTimerRef.current);
    if (isHuge) {
      deferredSyncTimerRef.current = setTimeout(() => {
        deferredSyncTimerRef.current = null;
        run();
      }, 120);
    } else {
      run();
    }
  }, [analyzeContent]);

  useEffect(() => {
    return () => {
      if (deferredSyncTimerRef.current) {
        clearTimeout(deferredSyncTimerRef.current);
        deferredSyncTimerRef.current = null;
      }
      if (deferredStatsTimerRef.current) {
        clearTimeout(deferredStatsTimerRef.current);
        deferredStatsTimerRef.current = null;
      }
    };
  }, []);

  const executeTableAction = useCallback((action: string, payload?: any) => {
    const vd = vditorInstance.current;
    if (!vd) return;
    dispatchTableAction(action, payload, {
      vditor: vd,
      onUpdate: (val) => {
        onChange(val);
        analyzeContent(val);
      },
      openGridPicker: () => {
        setTableAnchorPos(getTableAnchorPos());
        setShowGridPicker(true);
        setShowTablePopover(false);
      },
      setTableContext,
    });
  }, [onChange, analyzeContent, getTableAnchorPos]);

  const handlePickAndInsertImage = useCallback(async () => {
    const vd = vditorInstance.current;
    if (!vd) return;
    if (!window.electronAPI?.pickImage) {
      vd.insertValue('![图片描述](./assets/image.png)');
      return;
    }
    const res = await window.electronAPI.pickImage({
      docPath: docPathRef.current,
      workspacePath: workspacePathRef.current,
    });
    if (res) {
      const alt = res.fileName.replace(/\.[^.]+$/, '');
      vd.insertValue(`![${alt}](${res.markdownPath})`);
      const val = vd.getValue();
      onChangeRef.current(val);
      analyzeContent(val);
    }
  }, [analyzeContent]);

  const handleExecuteContextMenuCommand = useCallback((command: string, payload?: any) => {
    const vd = vditorInstance.current;
    if (!vd) return;
    dispatchContextMenuCommand(command, payload, {
      vditor: vd,
      editorContainer: editorRef.current,
      selectedText: contextMenu?.selectedText || '',
      openFindBar,
      openGridPicker: () => {
        setTableAnchorPos(getTableAnchorPos());
        setShowGridPicker(true);
      },
      getActiveEditorReset,
      onChange,
      executeTableAction,
      onPickAndInsertImage: handlePickAndInsertImage,
      onPreviewImageSrc: (src) => onPreviewImageRef.current?.(resolveImageSrcForDesktop(src)),
      onRevealImageSrc: (src) => {
        const resolved = resolveImageSrcForDesktop(src);
        if (!/^(https?:|data:)/i.test(resolved)) {
          window.electronAPI?.showItemInFolder(resolved);
        }
      },
    });
  }, [contextMenu, executeTableAction, getTableAnchorPos, openFindBar, getActiveEditorReset, onChange, handlePickAndInsertImage, resolveImageSrcForDesktop]);

  // 按用户偏好视图模式初始化 Vditor（默认 'wysiwyg' / 传入偏好）
  useEffect(() => {
    if (!editorRef.current) return;

    const isLargeDoc = (value?.length || 0) > 50000;
    const isHugeDoc = (value?.length || 0) > 200000;
    const shouldDeferInit = (value?.length || 0) > 80000;
    let disposed = false;
    let initRafId: number | null = null;
    let initTimerId: ReturnType<typeof setTimeout> | null = null;
    let vditor: Vditor | null = null;
    let inputSyncTimer: ReturnType<typeof setTimeout> | null = null;
    let statsTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingVal: string | null = null;
    let scrollThrottleTimer: ReturnType<typeof setTimeout> | null = null;
    const scrollContainers: HTMLElement[] = [];
    const scrollCleanups: Array<() => void> = [];

    const flushPendingChange = () => {
      if (inputSyncTimer) {
        clearTimeout(inputSyncTimer);
        inputSyncTimer = null;
      }
      if (pendingVal !== null) {
        const val = pendingVal;
        pendingVal = null;
        onChange(val);
      }
    };

    const initialVditorMode = (editorMode === 'source' || editorMode === 'split') ? 'sv' : editorMode;
    const initVditor = () => {
      if (disposed || !editorRef.current) return;
      const created = new Vditor(editorRef.current, {
      value: value || '',
      mode: initialVditorMode, // 视图模式：'ir' | 'wysiwyg' | 'sv'
      cdn: './vditor', // 100% 纯本地离线静态资源
      theme: theme === 'dark' ? 'dark' : 'classic',
      lang: 'zh_CN',
      icon: 'ant',
      height: '100%',
      cache: {
        enable: false,
      },
      outline: {
        enable: false,
        position: 'left',
      },
      toolbarConfig: {
        pin: true,
      },
      toolbar: [
        'headings',
        'bold',
        'italic',
        'strike',
        'link',
        '|',
        'list',
        'ordered-list',
        'check',
        'outdent',
        'indent',
        '|',
        'quote',
        'line',
        'code',
        'inline-code',
        '|',
        'table',
        '|',
        'undo',
        'redo',
        '|',
        'edit-mode',
      ],
      preview: {
        mode: editorMode === 'split' ? 'both' : 'editor',
        maxWidth: 2560,
        theme: {
          current: theme === 'dark' ? 'dark' : 'light',
        },
        hljs: {
          style: getHljsStyleForTheme(theme, themeStyle),
          lineNumber: true,
        },
        math: {
          inlineDigit: true,
          engine: 'KaTeX',
        },
        markdown: {
          autoSpace: !isHugeDoc,
          toc: !isHugeDoc,
        },
      },
      link: {
        isOpen: false, // 禁用 Vditor 默认 window.open 以免弹出空白 Electron 子窗口
      },
      upload: {
        accept: 'image/*',
        multiple: true,
        handler: (files: File[]) => {
          if (!files || files.length === 0) return null;
          const saveApi = window.electronAPI?.saveAsset;
          if (!saveApi) {
            return '当前环境不支持本地图片落盘保存';
          }
          Promise.all(
            files.map(
              (file) =>
                new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = async () => {
                    try {
                      const saved = await saveApi({
                        docPath: docPathRef.current,
                        workspacePath: workspacePathRef.current,
                        fileName: file.name || 'pasted-image.png',
                        base64Data: String(reader.result || ''),
                      });
                      const alt = (file.name || 'image').replace(/\.[^.]+$/, '');
                      resolve(`![${alt}](${saved.markdownPath})`);
                    } catch (err) {
                      reject(err);
                    }
                  };
                  reader.onerror = () => reject(reader.error);
                  reader.readAsDataURL(file);
                })
            )
          )
            .then((snippets) => {
              if (snippets.length > 0 && vditorInstance.current) {
                vditorInstance.current.insertValue(snippets.join('\n'));
                scheduleDeferredFullSync(false);
              }
            })
            .catch((err) => console.error('Failed to save pasted/dropped image:', err));
          return null;
        },
      },
      after: () => {
        if (disposed) return;
        const finishAfter = (inst: Vditor) => {
          if (disposed) return;
          vditorInstance.current = inst;
          (window as any).__vditor = inst;
          (window as any).__triggerEditorChange = (val: string) => onChange(val);
          setIsReady(true);
        };
        if (vditor) {
          finishAfter(vditor);
        } else {
          setTimeout(() => {
            if (vditor) finishAfter(vditor);
          }, 0);
        }

        // 首帧推迟字数与大纲分析，确保超大文档首屏立即绘制
        requestAnimationFrame(() => {
          analyzeContent(value || '');
          applyImageSizesInContainer(editorRef.current);
          applyTableColumnWidthsInContainer(editorRef.current);
        });

        if (editorMode === 'source') {
          vditor.setPreviewMode('editor');
        } else if (editorMode === 'split') {
          vditor.setPreviewMode('both');
        }

        // 仅当存在历史滚动位置时才查询可见容器并恢复，避免冷启动额外布局读取
        if (initialScrollTop && initialScrollTop > 0) {
          const activeReset =
            Array.from(editorRef.current?.querySelectorAll<HTMLElement>('.vditor-reset') || []).find(
              el => el.clientHeight > 0
            ) || (editorRef.current?.querySelector('.vditor-reset') as HTMLElement | null);
          if (activeReset) {
            setTimeout(() => {
              if (activeReset) activeReset.scrollTop = initialScrollTop;
            }, 80);
          }
        }

        editorRef.current?.querySelectorAll<HTMLElement>('.vditor-reset, .vditor-sv').forEach((el) => {
          scrollContainers.push(el);
          const onElScroll = () => {
            if (scrollThrottleTimer) return;
            scrollThrottleTimer = setTimeout(() => {
              scrollThrottleTimer = null;
              onScrollChange?.(el.scrollTop);
            }, 150);
          };
          el.addEventListener('scroll', onElScroll, { passive: true });
          scrollCleanups.push(() => el.removeEventListener('scroll', onElScroll));
        });

        // 优化全部工具栏按钮悬浮提示（仅使用 aria-label，避免系统默认白框 tooltip）
        const buttons = editorRef.current?.querySelectorAll<HTMLButtonElement>('.vditor-toolbar__item button');
        buttons?.forEach((btn) => {
          const type = btn.getAttribute('data-type') || '';
          const label = TOOLBAR_TOOLTIPS[type] || btn.getAttribute('aria-label') || '';
          if (label) {
            btn.setAttribute('aria-label', label);
          }
          btn.removeAttribute('title');
        });
      },
      input: (val: string) => {
        isInternalChange.current = true;
        pendingVal = val;

        // 防抖更新全局状态与字数统计，保障 30 万+ 字符文档流畅输入
        const changeDelay = val.length > 50000 || isLargeDoc ? 240 : 120;
        const statsDelay = val.length > 50000 || isLargeDoc ? 450 : 200;

        if (inputSyncTimer) clearTimeout(inputSyncTimer);
        inputSyncTimer = setTimeout(() => {
          inputSyncTimer = null;
          if (pendingVal !== null) {
            const latest = pendingVal;
            pendingVal = null;
            lastEmittedValueRef.current = latest;
            lastMountedValueRef.current = latest;
            onChange(latest);
          }
          setTimeout(() => {
            isInternalChange.current = false;
          }, 60);
        }, changeDelay);

        if (statsTimer) clearTimeout(statsTimer);
        statsTimer = setTimeout(() => {
          statsTimer = null;
          analyzeContent(val);
        }, statsDelay);
      },
    });
      vditor = created;
    };

    if (shouldDeferInit) {
      // 超大文档先让浏览器完成标签高亮与骨架屏绘制，再在下一帧异步启动 Lute 解析与 DOM 构建
      initRafId = requestAnimationFrame(() => {
        initRafId = null;
        if (disposed) return;
        initTimerId = setTimeout(() => {
          initTimerId = null;
          initVditor();
        }, 0);
      });
    } else {
      initVditor();
    }

    return () => {
      disposed = true;
      if (initRafId !== null) cancelAnimationFrame(initRafId);
      if (initTimerId !== null) clearTimeout(initTimerId);
      flushPendingChange();
      if (statsTimer) clearTimeout(statsTimer);
      if (scrollThrottleTimer) clearTimeout(scrollThrottleTimer);
      scrollCleanups.forEach(fn => fn());
      if (vditor) {
        try {
          if ((window as any).__vditor === vditor) {
            (window as any).__vditor = null;
          }
          vditor.destroy();
        } catch (err) {
          // 忽略异常
        }
      }
    };
  }, []);

  // 当前活动文档外部切换时同步内容（持久化 lastMountedValueRef，避免保活切回时误触发 100万+ 字符 getValue/setValue 序列化与滚回顶部）
  useEffect(() => {
    if (!isActive || !isReady || !vditorInstance.current || isInternalChange.current) return;
    if (lastEmittedValueRef.current === value || lastMountedValueRef.current === value) {
      return;
    }
    const currentVal = vditorInstance.current.getValue();
    lastMountedValueRef.current = value || '';
    lastEmittedValueRef.current = value || '';
    if (currentVal !== value) {
      vditorInstance.current.setValue(value || '');
      requestAnimationFrame(() => analyzeContent(value || ''));
    }
  }, [value, isReady, isActive, analyzeContent]);

  // 保活标签页切换前后台：保存/校验滚动位置，秒级恢复缓存统计与全局引用，切走时收起浮动菜单
  useEffect(() => {
    if (!isReady) return;
    if (isActive) {
      if (vditorInstance.current) {
        (window as any).__vditor = vditorInstance.current;
        (window as any).__triggerEditorChange = (val: string) => onChangeRef.current(val);
      }
      if (lastAnalysisRef.current) {
        const cached = lastAnalysisRef.current;
        const statsRaf = requestAnimationFrame(() => {
          if (!isActiveRef.current) return;
          onStatsChangeRef.current?.(cached.stats);
          onHeadingsChangeRef.current?.(cached.headings);
        });
        const savedTop = savedScrollTopRef.current;
        if (savedTop !== null && savedTop > 0) {
          const el = getActiveEditorReset();
          if (el && Math.abs(el.scrollTop - savedTop) > 2) {
            el.scrollTop = savedTop;
          }
        }
        return () => cancelAnimationFrame(statsRaf);
      }
      requestAnimationFrame(() => analyzeContent(value || ''));
      const savedTop = savedScrollTopRef.current;
      if (savedTop !== null && savedTop > 0) {
        const el = getActiveEditorReset();
        if (el && Math.abs(el.scrollTop - savedTop) > 2) {
          el.scrollTop = savedTop;
        }
      }
    } else {
      const el = getActiveEditorReset();
      if (el) {
        savedScrollTopRef.current = el.scrollTop;
      }
      setContextMenu(null);
      setHoverLinkTooltip(null);
      setShowGridPicker(false);
      setShowTablePopover(false);
      setShowSlashMenu(false);
      setCodeLangPicker(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      setWikiMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
    }
  }, [isActive, isReady, analyzeContent, getActiveEditorReset]);

  // 动态切换深/浅昼夜主题与显示风格样式
  useEffect(() => {
    if (isReady && vditorInstance.current) {
      vditorInstance.current.setTheme(
        theme === 'dark' ? 'dark' : 'classic',
        theme === 'dark' ? 'dark' : 'light',
        getHljsStyleForTheme(theme, themeStyle)
      );
    }
  }, [theme, themeStyle, isReady]);

  // 代码块语言自动补全与键盘/点击交互（方向键、回车、点击选中）
  useEffect(() => {
    const editorContainer = editorRef.current;
    if (!isReady || !editorContainer) return;

    let activeCodeInfoEl: HTMLElement | null = null;
    let activeWysiwygCodeBlockEl: HTMLElement | null = null;
    let activeWysiwygLangInputEl: HTMLInputElement | null = null;
    let suppressHintUntil = 0;

    const findExpandedWysiwygCodeBlock = (): HTMLElement | null => {
      if (
        activeWysiwygCodeBlockEl &&
        editorContainer.contains(activeWysiwygCodeBlockEl) &&
        (activeWysiwygCodeBlockEl.firstElementChild as HTMLElement | null)?.style?.display !== 'none'
      ) {
        return activeWysiwygCodeBlockEl;
      }
      const blocks = Array.from(
        editorContainer.querySelectorAll('.vditor-wysiwyg .vditor-wysiwyg__block[data-type="code-block"]')
      ) as HTMLElement[];
      const expanded = blocks.find((block) => {
        const pre = block.querySelector('pre.vditor-wysiwyg__pre') as HTMLElement | null;
        return pre ? pre.style.display === 'block' || window.getComputedStyle(pre).display !== 'none' : false;
      });
      if (expanded) return expanded;

      const sel = window.getSelection();
      const anchor = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).startContainer : null;
      const anchorEl = anchor?.nodeType === 3 ? anchor.parentElement : (anchor as HTMLElement | null);
      const fromSel = anchorEl?.closest?.('.vditor-wysiwyg__block[data-type="code-block"]') as HTMLElement | null;
      if (fromSel && editorContainer.contains(fromSel)) return fromSel;

      if (activeWysiwygCodeBlockEl && editorContainer.contains(activeWysiwygCodeBlockEl)) {
        return activeWysiwygCodeBlockEl;
      }
      return null;
    };

    const getClickedWysiwygBadgeMetrics = (target: HTMLElement | null, clientX: number, clientY: number) => {
      const blockEl = target?.closest?.('.vditor-wysiwyg__block[data-type="code-block"]') as HTMLElement | null;
      if (!blockEl || !editorContainer.contains(blockEl) || !blockEl.hasAttribute('data-code-lang')) {
        return null;
      }
      const rect = blockEl.getBoundingClientRect();
      const afterStyle = window.getComputedStyle(blockEl, '::after');
      if (!afterStyle || afterStyle.content === 'none') {
        return null;
      }
      const rightOffset = parseFloat(afterStyle.right) || 14;
      const bottomOffset = parseFloat(afterStyle.bottom) || 9;
      const width = Math.max(parseFloat(afterStyle.width) || 44, 32);
      const height = Math.max(parseFloat(afterStyle.height) || 22, 20);
      const pad = 5;
      const badgeRight = rect.right - rightOffset;
      const badgeLeft = badgeRight - width;
      const badgeBottom = rect.bottom - bottomOffset;
      const badgeTop = badgeBottom - height;
      if (
        clientX >= badgeLeft - pad &&
        clientX <= badgeRight + pad &&
        clientY >= badgeTop - pad &&
        clientY <= badgeBottom + pad
      ) {
        return {
          blockEl,
          anchorRect: {
            left: badgeLeft,
            top: badgeTop,
            right: badgeRight,
            bottom: badgeBottom,
          },
        };
      }
      return null;
    };

    const handleFocusOrInput = (e: Event) => {
      const target = e.target as HTMLElement;
      const infoEl = target?.closest?.('[data-type="code-block-info"]') as HTMLElement;
      if (infoEl) {
        activeCodeInfoEl = infoEl;
      }
      const wysiwygBlock = target?.closest?.('.vditor-wysiwyg__block[data-type="code-block"]') as HTMLElement | null;
      if (wysiwygBlock) {
        activeWysiwygCodeBlockEl = wysiwygBlock;
      }
      if (
        target instanceof HTMLInputElement &&
        target.classList.contains('vditor-input') &&
        target.closest('.vditor-wysiwyg .vditor-panel--none')
      ) {
        activeWysiwygLangInputEl = target;
      }
    };

    const hideVditorHint = (vd: any, recentLang?: string) => {
      const hintEl = (editorContainer.querySelector('.vditor-content > .vditor-hint') ||
        document.querySelector('.vditor-hint')) as HTMLElement | null;
      if (hintEl) {
        hintEl.style.display = 'none';
        hintEl.innerHTML = '';
      }
      if (vd?.hint?.element) {
        vd.hint.element.style.display = 'none';
        vd.hint.element.innerHTML = '';
        if (recentLang) {
          vd.hint.recentLanguage = recentLang;
        }
      }
    };

    const commitEditorChangeAndUndo = (vd: any) => {
      if (!vditorInstance.current) return;
      scheduleDeferredFullSync(true);
    };

    const applyLanguageSelection = (selectedLang: string) => {
      suppressHintUntil = Date.now() + 600;

      const cleanLang = decodeURIComponent(selectedLang).trim().toLowerCase();
      if (!cleanLang) return;

      const vd = (vditorInstance.current as any)?.vditor;

      // 优先检查 IR 模式下的 [data-type="code-block-info"]
      let infoEl = activeCodeInfoEl;
      if (!infoEl || !editorContainer.contains(infoEl)) {
        infoEl = editorContainer.querySelector('.vditor-ir__node--expand [data-type="code-block-info"]') as HTMLElement;
      }
      if (!infoEl) {
        infoEl = editorContainer.querySelector('[data-type="code-block-info"]:focus') as HTMLElement;
      }

      if (infoEl) {
        // 1. 更新语言标记文本内容
        infoEl.textContent = '\u200B' + cleanLang;

        // 2. 更新代码块 code 标签的语言类名
        const blockEl = infoEl.closest('[data-type="code-block"]');
        if (blockEl) {
          blockEl.querySelectorAll('code').forEach((c) => {
            c.className = 'language-' + cleanLang;
          });
        }

        // 3. 强制隐藏并清空语言补全浮窗
        hideVditorHint(vd, cleanLang);

        // 4. 失焦语言标记并将光标移入代码正文区
        infoEl.blur();
        const codeNode = blockEl?.querySelector('code');
        if (codeNode) {
          try {
            const range = document.createRange();
            range.selectNodeContents(codeNode);
            range.collapse(true);
            const sel = window.getSelection();
            sel?.removeAllRanges();
            sel?.addRange(range);
          } catch (e) {
            // 忽略异常
          }
        }

        // 5. 直接同步 Markdown 值而不触发语言提示弹窗
        commitEditorChangeAndUndo(vd);
        return;
      }

      // WYSIWYG 模式：处理 .vditor-panel--none .vditor-input 语言补全选中
      const langInput =
        (activeWysiwygLangInputEl && editorContainer.contains(activeWysiwygLangInputEl)
          ? activeWysiwygLangInputEl
          : null) ||
        (document.activeElement instanceof HTMLInputElement &&
        document.activeElement.classList.contains('vditor-input') &&
        document.activeElement.closest('.vditor-wysiwyg .vditor-panel--none')
          ? document.activeElement
          : null) ||
        (editorContainer.querySelector('.vditor-wysiwyg .vditor-panel--none input.vditor-input') as HTMLInputElement | null);

      const wysiwygBlock = findExpandedWysiwygCodeBlock();
      if (!updateWysiwygCodeBlockDomLang(editorContainer, wysiwygBlock, cleanLang, langInput, true)) {
        return;
      }

      hideVditorHint(vd, cleanLang);
      commitEditorChangeAndUndo(vd);
    };

    // 持续记录编辑器最近有效选区，防止点击工具栏导致选区丢失
    let savedSelection: {
      text: string;
      range: Range | null;
      blocks: HTMLElement[];
    } = { text: '', range: null, blocks: [] };

    const getActiveModeRoot = () => {
      const vd = (vditorInstance.current as any)?.vditor;
      if (!vd) return null;
      const isWysiwyg = vd.currentMode === 'wysiwyg';
      const modeObj = isWysiwyg ? vd.wysiwyg : vd.ir;
      if (!modeObj?.element) return null;
      return { vd, isWysiwyg, modeObj, rootEl: modeObj.element as HTMLElement };
    };

    const findBlock = (node: Node | null, rootEl: HTMLElement): HTMLElement | null => {
      let curr = node;
      while (curr && curr !== rootEl) {
        if (
          curr.nodeType === Node.ELEMENT_NODE &&
          ((curr as HTMLElement).getAttribute('data-block') === '0' || curr.parentNode === rootEl)
        ) {
          return curr as HTMLElement;
        }
        curr = curr.parentNode;
      }
      return null;
    };

    const updateSavedSelection = () => {
      const state = getActiveModeRoot();
      if (!state) return;
      const { rootEl } = state;

      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;

      const range = sel.getRangeAt(0);
      if (!rootEl.contains(range.startContainer) && !rootEl.contains(range.endContainer)) {
        return;
      }

      const text = sel.toString().trim();
      const startBlock = findBlock(range.startContainer, rootEl);
      const endBlock = findBlock(range.endContainer, rootEl);
      const blocks: HTMLElement[] = [];

      if (startBlock && endBlock) {
        if (startBlock === endBlock) {
          blocks.push(startBlock);
        } else {
          let curr: Element | null = startBlock;
          while (curr) {
            if (curr.getAttribute('data-block') === '0' || curr.parentNode === rootEl) {
              blocks.push(curr as HTMLElement);
            }
            if (curr === endBlock) break;
            curr = curr.nextElementSibling;
          }
        }
      } else if (startBlock) {
        blocks.push(startBlock);
      }

      savedSelection = {
        text,
        range: range.cloneRange(),
        blocks,
      };

      // 动态追踪当前焦点所属块节点（表格、代码块、公式块、引用块、列表、链接/图片或顶层块）
      const anchorEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;
      const ownerEl = anchorEl?.closest?.(
        'table, [data-type="code-block"], .vditor-wysiwyg__block, [data-type="math-block"], [data-type="html-block"], [data-type="yaml-front-matter"], [data-type="footnotes-block"], [data-type="link-ref"], blockquote, ul, ol, a, img, [data-block="0"]'
      ) as HTMLElement | null;
      setActiveBlockOwner(prev => (prev === ownerEl ? prev : ownerEl));

      const ctx = getTableContext(vditorInstance.current, range);
      setTableContext(prev => (!prev.inTable && !ctx.inTable ? prev : ctx));

      const tableBtn = editorContainer.querySelector('.vditor-toolbar button[data-type="table"]') as HTMLButtonElement;
      if (tableBtn) {
        if (ctx.inTable) {
          tableBtn.setAttribute('aria-label', '表格操作工具箱 (Ctrl+T)');
          tableBtn.classList.add('vditor-menu--current');
        } else {
          tableBtn.setAttribute('aria-label', '插入表格 / 表格工具箱 (Ctrl+T)');
          tableBtn.classList.remove('vditor-menu--current');
        }
      }
    };

    let selRafId: number | null = null;
    const scheduleSelectionUpdate = () => {
      if (!isActiveRef.current) return;
      if (selRafId !== null) return;
      selRafId = requestAnimationFrame(() => {
        selRafId = null;
        if (isActiveRef.current) updateSavedSelection();
      });
    };

    document.addEventListener('selectionchange', scheduleSelectionUpdate);

    // 拦截 mousedown 失焦，保护代码语言输入区焦点与右下角语言标签点击
    const handleMouseDownCapture = (e: MouseEvent) => {
      if (!isActiveRef.current) return;
      const target = e.target as HTMLElement;
      // 不拦截工具栏下拉菜单或标题按钮！
      if (target?.closest?.('.vditor-toolbar') || target?.closest?.('.vditor-panel--arrow')) {
        return;
      }

      const btn = target?.closest?.('.vditor-hint button') as HTMLButtonElement;
      if (btn) {
        e.preventDefault();
        return;
      }

      if (e.button === 0 && getClickedWysiwygBadgeMetrics(target, e.clientX, e.clientY)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    // 标题级别应用引擎
    // 无论是聚焦光标在某一行，还是选中了文本：
    // 1. 若当前行/块已有文本：直接将该行/块转换为目标标题级别（H1~H6 或正文段落）
    // 2. 若当前行/块为空行：转换为对应级别的空标题
    const applyHeading = (targetLevel: number) => {
      const state = getActiveModeRoot();
      if (!state) return;
      const { vd, isWysiwyg, modeObj, rootEl } = state;

      const lute = vd.lute || (window as any).Lute?.New();

      const sel = window.getSelection();
      let currentRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      if (!currentRange || !rootEl.contains(currentRange.startContainer)) {
        if (savedSelection.range && rootEl.contains(savedSelection.range.startContainer)) {
          currentRange = savedSelection.range;
        } else if (modeObj.range) {
          currentRange = modeObj.range;
        }
      }

      const startBlock = currentRange ? findBlock(currentRange.startContainer, rootEl) : null;
      const endBlock = currentRange ? findBlock(currentRange.endContainer, rootEl) : null;

      let blocks: HTMLElement[] = [];
      if (startBlock && endBlock) {
        if (startBlock === endBlock) {
          blocks = [startBlock];
        } else {
          let curr: Element | null = startBlock;
          while (curr) {
            if (curr.getAttribute('data-block') === '0' || curr.parentNode === rootEl) {
              blocks.push(curr as HTMLElement);
            }
            if (curr === endBlock) break;
            curr = curr.nextElementSibling;
          }
        }
      } else if (startBlock) {
        blocks = [startBlock];
      } else if (savedSelection.blocks.length > 0) {
        blocks = savedSelection.blocks.filter((b) => rootEl.contains(b));
      } else {
        const fallback = rootEl.querySelector('.vditor-ir__node--expand') || rootEl.firstElementChild;
        if (fallback) blocks = [fallback as HTMLElement];
      }

      if (blocks.length === 0) return;

      let lastUpdatedNode: HTMLElement | null = null;

      blocks.forEach((b) => {
        const clone = b.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.vditor-ir__marker').forEach((m) => m.remove());
        const cleanText = clone.textContent?.trim() || '';

        let newMarkdown = '';
        if (cleanText.length > 0) {
          newMarkdown = targetLevel === 0 ? cleanText : '#'.repeat(targetLevel) + ' ' + cleanText;
        } else {
          newMarkdown = targetLevel === 0 ? '' : '#'.repeat(targetLevel) + ' ';
        }

        const newHtml = isWysiwyg && lute?.SpinVditorDOM
          ? lute.SpinVditorDOM(newMarkdown)
          : lute.SpinVditorIRDOM(newMarkdown);
        const temp = document.createElement('div');
        temp.innerHTML = newHtml;
        const newNode = temp.firstElementChild as HTMLElement;

        if (newNode && b.parentNode) {
          b.parentNode.replaceChild(newNode, b);
          lastUpdatedNode = newNode;
        }
      });

      if (lastUpdatedNode) {
        try {
          const range = document.createRange();
          range.selectNodeContents(lastUpdatedNode);
          range.collapse(false);
          const currentSel = window.getSelection();
          currentSel?.removeAllRanges();
          currentSel?.addRange(range);
          modeObj.range = range;
        } catch (e) {
          // 忽略异常
        }
      }

      // 重置已保存选区
      savedSelection = { text: '', range: null, blocks: [] };

      // 关闭标题下拉菜单
      const headingPanel = editorContainer.querySelector('.vditor-toolbar__item .vditor-panel--arrow') as HTMLElement;
      if (headingPanel) {
        headingPanel.style.display = 'none';
      }
      const headingBtn = editorContainer.querySelector('[data-type="headings"]') as HTMLElement;
      if (headingBtn) {
        if (targetLevel === 0) {
          headingBtn.classList.remove('vditor-menu--current');
        } else {
          headingBtn.classList.add('vditor-menu--current');
        }
        headingBtn.blur();
      }

      // 将焦点还原至编辑区
      rootEl.focus({ preventScroll: true });

      // 同步文档状态与撤销栈
      if (vditorInstance.current) {
        scheduleDeferredFullSync(true);
      }
    };

    // 绑定标题主按钮：点击仅展开/收起下拉面板，绝不直接取消标题
    const mainHeadingBtn = editorContainer.querySelector('[data-type="headings"]') as HTMLButtonElement;
    if (mainHeadingBtn) {
      const newMainHeadingBtn = mainHeadingBtn.cloneNode(true) as HTMLButtonElement;
      mainHeadingBtn.parentNode?.replaceChild(newMainHeadingBtn, mainHeadingBtn);

      newMainHeadingBtn.addEventListener('mousedown', (e) => {
        updateSavedSelection();
        e.preventDefault();
        e.stopPropagation();
      });

      newMainHeadingBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        updateSavedSelection();

        const panel = editorContainer.querySelector('.vditor-toolbar__item .vditor-panel--arrow') as HTMLElement;
        if (!panel) return;

        // 切换面板显示状态（禁止直接移除标题）
        if (panel.style.display === 'block') {
          panel.style.display = 'none';
        } else {
          // 若有其他工具栏浮窗展开则先关闭
          editorContainer.querySelectorAll<HTMLElement>('.vditor-panel--arrow').forEach((p) => {
            if (p !== panel) p.style.display = 'none';
          });
          panel.style.display = 'block';
        }
      });
    }

    // Bind and format the heading dropdown card buttons (一级标题 ~ 六级标题 + 正文段落)
    const headingPanel = editorContainer.querySelector('.vditor-toolbar__item .vditor-panel--arrow');
    if (headingPanel) {
      const headingNames = ['一级标题', '二级标题', '三级标题', '四级标题', '五级标题', '六级标题'];
      const buttons = headingPanel.querySelectorAll<HTMLButtonElement>('button[data-tag]');
      buttons.forEach((btn, index) => {
        const level = index + 1;
        // 克隆按钮节点以彻底移除 Vditor 原生冲突点击事件
        const newBtn = btn.cloneNode(false) as HTMLButtonElement;
        newBtn.innerHTML = `<span>${headingNames[index]}</span><span class="hotkey-tip">&lt;Ctrl+${level}&gt;</span>`;
        btn.parentNode?.replaceChild(newBtn, btn);

        // 阻止 mousedown 导致编辑器失去焦点或取消选中
        newBtn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
        });

        newBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          applyHeading(level);
        });
      });

      // Add divider and paragraph option (正文段落 <Ctrl+0>) if not present
      if (!headingPanel.querySelector('button[data-tag="p"]')) {
        const divider = document.createElement('div');
        divider.style.borderTop = '1px solid #3f3f46';
        divider.style.margin = '4px 0';
        headingPanel.appendChild(divider);

        const pBtn = document.createElement('button');
        pBtn.setAttribute('data-tag', 'p');
        pBtn.innerHTML = `<span>正文段落</span><span class="hotkey-tip">&lt;Ctrl+0&gt;</span>`;
        pBtn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
        pBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          applyHeading(0);
        });
        headingPanel.appendChild(pBtn);
      }
    }

    // 绑定表格主按钮：表外弹出网格选择器，表内弹出表格操作命令面板
    const mainTableBtn = editorContainer.querySelector('.vditor-toolbar button[data-type="table"]') as HTMLButtonElement;
    if (mainTableBtn) {
      const newMainTableBtn = mainTableBtn.cloneNode(true) as HTMLButtonElement;
      mainTableBtn.parentNode?.replaceChild(newMainTableBtn, mainTableBtn);

      newMainTableBtn.addEventListener('mousedown', (e) => {
        updateSavedSelection();
        e.preventDefault();
        e.stopPropagation();
      });

      newMainTableBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        updateSavedSelection();

        setTableAnchorPos(getTableAnchorPos());

        const ctx = getTableContext(vditorInstance.current);
        setTableContext(ctx);

        if (ctx.inTable) {
          setShowTablePopover(prev => !prev);
          setShowGridPicker(false);
        } else {
          setShowGridPicker(prev => !prev);
          setShowTablePopover(false);
        }
      });
    }

    // 点击语言提示项或代码块右下角语言标签：应用或编辑所选编程语言
    const handleClickCapture = (e: MouseEvent) => {
      if (!isActiveRef.current) return;
      const target = e.target as HTMLElement;
      // 不拦截工具栏下拉菜单或标题按钮！
      if (target?.closest?.('.vditor-toolbar') || target?.closest?.('.vditor-panel--arrow')) {
        return;
      }

      const btn = target?.closest?.('.vditor-hint button') as HTMLButtonElement;
      if (btn) {
        if (btn.hasAttribute('data-tag') || btn.hasAttribute('data-mode')) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const rawVal = btn.getAttribute('data-value') || btn.textContent || '';
        applyLanguageSelection(rawVal);
        return;
      }

      if (e.button === 0) {
        const badgeHit = getClickedWysiwygBadgeMetrics(target, e.clientX, e.clientY);
        if (badgeHit) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();

          const vd = (vditorInstance.current as any)?.vditor;
          hideVditorHint(vd);

          const currentLang = (badgeHit.blockEl.getAttribute('data-code-lang') || 'text').trim().toLowerCase();
          setCodeLangPicker({
            isOpen: true,
            anchorRect: badgeHit.anchorRect,
            currentLang,
            blockEl: badgeHit.blockEl,
          });
        }
      }
    };

    // Mode switcher (即时渲染 IR / 所见即所得 WYSIWYG / 源码模式 Source / 分屏预览 Split)
    const applyEditorMode = (targetMode: EditorMode) => {
      const vdInst = vditorInstance.current;
      const vd = (vdInst as any)?.vditor;
      if (!vdInst || !vd) return;

      const editModePanel = editorRef.current?.querySelector('.vditor-toolbar button[data-type="edit-mode"]')?.parentElement?.querySelector('.vditor-panel--arrow') as HTMLElement | null;
      if (editModePanel) {
        editModePanel.style.display = 'none';
      }

      if (targetMode === 'ir' || targetMode === 'wysiwyg') {
        lastRichModeRef.current = targetMode;
        if (vd.currentMode !== targetMode) {
          const nativeBtn = editorRef.current?.querySelector(`.vditor-toolbar button[data-mode="${targetMode}"]`) as HTMLButtonElement | null;
          nativeBtn?.click();
        }
      } else if (targetMode === 'source') {
        if (vd.currentMode !== 'sv') {
          const nativeBtn = editorRef.current?.querySelector('.vditor-toolbar button[data-mode="sv"]') as HTMLButtonElement | null;
          nativeBtn?.click();
        }
        vdInst.setPreviewMode('editor');
      } else if (targetMode === 'split') {
        if (vd.currentMode !== 'sv') {
          const nativeBtn = editorRef.current?.querySelector('.vditor-toolbar button[data-mode="sv"]') as HTMLButtonElement | null;
          nativeBtn?.click();
        }
        vdInst.setPreviewMode('both');
      }

      currentModeRef.current = targetMode;
      onEditorModeChange?.(targetMode);

      // 同步高亮自定义及原生视图切换菜单中的当前模式项
      if (editModePanel) {
        editModePanel.querySelectorAll('button').forEach(btn => {
          const m = btn.getAttribute('data-mf-mode') || btn.getAttribute('data-mode');
          btn.classList.toggle('vditor-menu--current', m === targetMode);
        });
      }
    };

    const toggleSourceMode = () => {
      const targetMode: EditorMode = currentModeRef.current === 'source'
        ? lastRichModeRef.current
        : 'source';
      applyEditorMode(targetMode);
    };

    // Enhance Edit Mode dropdown with 4 distinct modes: 即时渲染, 所见即所得, 源码模式, 分屏预览
    const editModeBtnWrap = editorContainer.querySelector('.vditor-toolbar button[data-type="edit-mode"]')?.parentElement;
    const editModePanel = editModeBtnWrap?.querySelector('.vditor-panel--arrow');
    if (editModePanel) {
      // 保留隐藏的原生视图切换按钮，确保 Vditor 内部切换处理器正常运行
      const nativeWysiwyg = editModePanel.querySelector('button[data-mode="wysiwyg"]') as HTMLButtonElement | null;
      const nativeIr = editModePanel.querySelector('button[data-mode="ir"]') as HTMLButtonElement | null;
      const nativeSv = editModePanel.querySelector('button[data-mode="sv"]') as HTMLButtonElement | null;

      if (nativeWysiwyg && nativeIr && nativeSv && !editModePanel.querySelector('[data-mf-mode="source"]')) {
        [nativeWysiwyg, nativeIr, nativeSv].forEach(b => {
          b.style.setProperty('display', 'none', 'important');
        });

        const modes: { id: EditorMode; label: string; hotkey?: string }[] = [
          { id: 'wysiwyg', label: '所见即所得', hotkey: 'Ctrl+Alt+7' },
          { id: 'ir', label: '即时渲染 (IR)', hotkey: 'Ctrl+Alt+8' },
          { id: 'source', label: '源码模式 (纯文本)', hotkey: 'Ctrl+/' },
          { id: 'split', label: '分屏预览 (双栏)', hotkey: 'Ctrl+Alt+9' },
        ];

        modes.forEach(({ id, label, hotkey }) => {
          const btn = document.createElement('button');
          btn.setAttribute('data-mf-mode', id);
          if (id === currentModeRef.current) {
            btn.classList.add('vditor-menu--current');
          }
          btn.innerHTML = `<span>${label}</span>${hotkey ? `<span class="hotkey-tip">&lt;${hotkey}&gt;</span>` : ''}`;
          btn.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
          });
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            applyEditorMode(id);
          });
          editModePanel.appendChild(btn);
        });
      }
    }

    const handleSetEditorModeEvent = (e: Event) => {
      if (!isActiveRef.current) return;
      const detail = (e as CustomEvent)?.detail || {};
      if (detail.mode === 'toggle-source') {
        toggleSourceMode();
      } else if (detail.mode) {
        applyEditorMode(detail.mode as EditorMode);
      }
    };
    window.addEventListener('markforge-set-editor-mode', handleSetEditorModeEvent);

    // 键盘快捷键导航（Ctrl+1..6、Ctrl+0、Ctrl+/、Ctrl+T、Ctrl+Enter、Alt+方向键、Tab）
    const handleKeyDownCapture = (e: KeyboardEvent) => {
      if (!isActiveRef.current) return;
      // 标题、视图与表格快捷键：Ctrl+1..6、Ctrl+0、Ctrl+/、Ctrl+T、Ctrl+U
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          applyHeading(parseInt(e.key, 10));
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          applyHeading(0); // 还原为普通正文段落
          return;
        }
        if (e.key === '/') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          toggleSourceMode();
          return;
        }
        if (e.key.toLowerCase() === 'u') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          const selText = window.getSelection()?.toString() || '';
          vditorInstance.current?.insertValue(`<u>${selText || '下划线文本'}</u>`);
          return;
        }
        if (e.key.toLowerCase() === 't') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setTableAnchorPos(getTableAnchorPos());
          const ctx = getTableContext(vditorInstance.current);
          setTableContext(ctx);
          if (ctx.inTable) {
            setShowTablePopover(prev => !prev);
            setShowGridPicker(false);
          } else {
            setShowGridPicker(prev => !prev);
            setShowTablePopover(false);
          }
          return;
        }
        // Ctrl+Enter：位于表格内时在下方插入新行
        if (e.key === 'Enter') {
          const ctx = getTableContext(vditorInstance.current);
          if (ctx.inTable) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            executeTableAction('insert-row-below');
            return;
          }
        }
      }

      // 删除表格行：Ctrl+Shift+Backspace；插入公式块：Ctrl+Shift+M
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        vditorInstance.current?.insertValue('\n$$\n\\sum_{i=1}^n x_i\n$$\n');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key === 'Backspace') {
        const ctx = getTableContext(vditorInstance.current);
        if (ctx.inTable) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          executeTableAction('delete-row');
          return;
        }
      }

      // 移动表格行/列：Alt+方向键
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          const ctx = getTableContext(vditorInstance.current);
          if (ctx.inTable) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            if (e.key === 'ArrowUp') executeTableAction('move-row-up');
            else if (e.key === 'ArrowDown') executeTableAction('move-row-down');
            else if (e.key === 'ArrowLeft') executeTableAction('move-col-left');
            else if (e.key === 'ArrowRight') executeTableAction('move-col-right');
            return;
          }
        }
      }

      // 表格单元格 Tab 连续跳格及末格自动新增行
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const hintEl = (document.querySelector('.vditor-content > .vditor-hint') || document.querySelector(':not(.vditor-toolbar) > .vditor-hint')) as HTMLElement;
        const isHintVisible = hintEl && (hintEl.style.display === 'block' || (hintEl.style.display !== 'none' && window.getComputedStyle(hintEl).display !== 'none'));
        if (!isHintVisible) {
          const ctx = getTableContext(vditorInstance.current);
          if (ctx.inTable) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            handleTableTab(vditorInstance.current, e.shiftKey, (val) => {
              onChange(val);
              analyzeContent(val);
            });
            setTableContext(getTableContext(vditorInstance.current));
            return;
          }
        }
      }

      // 代码块语言补全浮窗键盘选择导航
      const hintEl = (document.querySelector('.vditor-content > .vditor-hint') || document.querySelector(':not(.vditor-toolbar) > .vditor-hint')) as HTMLElement;
      if (!hintEl || hintEl.closest('.vditor-toolbar')) return;

      const isVisible = hintEl.style.display === 'block' || (hintEl.style.display !== 'none' && window.getComputedStyle(hintEl).display !== 'none');
      if (!isVisible) return;

      const buttons = Array.from(hintEl.querySelectorAll('button'));
      if (buttons.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const currentIndex = buttons.findIndex(b => b.classList.contains('vditor-hint--current'));
        buttons.forEach(b => b.classList.remove('vditor-hint--current'));
        const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % buttons.length;
        buttons[nextIndex].classList.add('vditor-hint--current');
        buttons[nextIndex].scrollIntoView({ block: 'nearest' });
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const currentIndex = buttons.findIndex(b => b.classList.contains('vditor-hint--current'));
        buttons.forEach(b => b.classList.remove('vditor-hint--current'));
        const prevIndex = currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1;
        buttons[prevIndex].classList.add('vditor-hint--current');
        buttons[prevIndex].scrollIntoView({ block: 'nearest' });
        return;
      }

      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        const currentBtn = (hintEl.querySelector('.vditor-hint--current') as HTMLButtonElement) || buttons[0];
        if (currentBtn) {
          const rawVal = currentBtn.getAttribute('data-value') || currentBtn.textContent || '';
          applyLanguageSelection(rawVal);
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hintEl.style.display = 'none';
        hintEl.innerHTML = '';
        return;
      }
    };

    // 点击外部区域时关闭标题下拉菜单
    const handleOutsideClick = (e: MouseEvent) => {
      if (!isActiveRef.current) return;
      const target = e.target as HTMLElement;
      if (!target?.closest?.('.vditor-toolbar__item')) {
        const panel = editorContainer.querySelector('.vditor-toolbar__item .vditor-panel--arrow') as HTMLElement;
        if (panel && panel.style.display !== 'none') {
          panel.style.display = 'none';
        }
        const headingBtn = editorContainer.querySelector('[data-type="headings"]') as HTMLElement;
        if (headingBtn) {
          headingBtn.classList.remove('vditor-menu--current');
        }
      }
    };

    // 使用 MutationObserver 在抑制窗口期内强制维持补全浮窗关闭
    const hintElement = editorContainer.querySelector('.vditor-content > .vditor-hint') as HTMLElement;
    let observer: MutationObserver | null = null;
    if (hintElement) {
      observer = new MutationObserver(() => {
        if (Date.now() < suppressHintUntil && hintElement.style.display !== 'none') {
          hintElement.style.display = 'none';
          hintElement.innerHTML = '';
        }
      });
      observer.observe(hintElement, { attributes: true, attributeFilter: ['style', 'class'], childList: true });
    }

    // 监听来自顶部标题栏菜单或全局派发的自定义编辑事件
    const handleCustomTableAction = (e: Event) => {
      if (!isActiveRef.current) return;
      const customEvent = e as CustomEvent;
      const { action, payload } = customEvent.detail || {};
      executeTableAction(action, payload);
    };

    const handleCustomHeadingAction = (e: Event) => {
      if (!isActiveRef.current) return;
      const customEvent = e as CustomEvent;
      const { level } = customEvent.detail || {};
      if (typeof level === 'number') {
        applyHeading(level);
      }
    };

    const handleCustomFormatAction = (e: Event) => {
      if (!isActiveRef.current) return;
      const vd = vditorInstance.current;
      if (!vd) return;
      const { action, payload } = (e as CustomEvent)?.detail || {};
      dispatchFormatAction(action, payload, {
        vditor: vd,
        editorContainer: editorRef.current,
        applyHeading,
        onChange,
        toggleSourceMode,
      });
    };

    window.addEventListener('markforge-table-action', handleCustomTableAction);
    window.addEventListener('markforge-heading-action', handleCustomHeadingAction);
    window.addEventListener('markforge-format-action', handleCustomFormatAction);

    // 自定义右键上下文菜单监听器
    const handleContextMenu = (e: MouseEvent) => {
      if (!isActiveRef.current) return;
      const target = e.target as HTMLElement;
      const vditorContent = editorContainer.querySelector('.vditor-content');
      if (!vditorContent || !vditorContent.contains(target)) {
        return;
      }

      const toolbar = editorContainer.querySelector('.vditor-toolbar');
      if (toolbar && toolbar.contains(target)) {
        return;
      }

      e.preventDefault();

      const sel = window.getSelection();
      const selectedText = sel ? sel.toString() : '';
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;

      const tblCtx = getTableContext(vditorInstance.current, range);

      const targetLink = extractLinkInfo(target);

      const imgEl = target.closest('img') || (target.tagName === 'IMG' ? target as HTMLImageElement : null);
      const targetImage = imgEl ? { src: imgEl.getAttribute('src') || '', alt: imgEl.getAttribute('alt') || '' } : null;

      setHoverLinkTooltip(null);
      setContextMenu({
        isOpen: true,
        x: e.clientX,
        y: e.clientY,
        selectedText,
        hasSelection: selectedText.trim().length > 0,
        isInTable: tblCtx ? !!tblCtx.inTable : false,
        tableContext: tblCtx,
        targetLink,
        targetImage,
      });
    };

    const handleScroll = (e: Event) => {
      if (!isActiveRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.context-menu-popover, .context-menu-submenu, [data-testid="code-lang-picker-popover"]')) {
        return;
      }
      setContextMenu(null);
      setHoverLinkTooltip(null);
      setCodeLangPicker(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      if (target?.closest?.('.vditor-reset, .vditor-sv, .vditor-content')) {
        const hintEl = editorContainer.querySelector('.vditor-hint') as HTMLElement | null;
        if (hintEl && hintEl.style.display !== 'none') {
          hintEl.style.display = 'none';
        }
      }
    };

    // 编辑器链接点击处理：支持 Ctrl+Click 跳转外链/双链及无感点击目录锚点
    const handleEditorLinkClick = (e: MouseEvent) => {
      if (e.button !== 0) return; // 仅响应鼠标左键主点击
      const target = e.target as HTMLElement;
      if (!target) return;
      if (target.closest('.vditor-toolbar') || target.closest('.vditor-panel') || target.closest('.vditor-hint')) return;

      const linkInfo = extractLinkInfo(target);
      if (!linkInfo || !linkInfo.href) {
        // 检测 [[WikiLink]] 双链的 Ctrl+Click 跳转
        if (e.ctrlKey || e.metaKey) {
          const textBlob = target.textContent || '';
          const wikiMatches = Array.from(textBlob.matchAll(/\[\[([^[\]|#\n]+?)(?:#[^[\]|\n]*)?(?:\|[^[\]\n]+?)?\]\]/g));
          if (wikiMatches.length > 0 && fileTreeRef.current.length > 0) {
            const notes = flattenMarkdownNotes(fileTreeRef.current);
            for (const m of wikiMatches) {
              const resolved = resolveWikiTarget(m[1], notes);
              if (resolved) {
                e.preventDefault();
                e.stopPropagation();
                onOpenWikiNoteRef.current?.(resolved.path);
                return;
              }
            }
          }
        }
        return;
      }

      const isCtrlOrCmd = e.ctrlKey || e.metaKey;

      if (linkInfo.isInternal) {
        // 文档内部锚点或 TOC 目录链接：
        // 按住 Ctrl 点击或点击未展开状态的链接节点时执行跳转
        const irNode = target.closest('.vditor-ir__node');
        const isExpanded = irNode?.classList.contains('vditor-ir__node--expand');

        if (isCtrlOrCmd || !isExpanded) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setHoverLinkTooltip(null);
          const scrollContainer =
            (target.closest('.vditor-reset') as HTMLElement | null) || getActiveEditorReset();
          const scrolled = scrollToHeadingByAnchor(linkInfo.href, linkInfo.text, scrollContainer);
          if (scrolled) {
            const vd = (vditorInstance.current as any)?.vditor;
            if (vd?.wysiwyg?.popover) {
              vd.wysiwyg.popover.style.display = 'none';
            }
            window.getSelection()?.removeAllRanges();
          }
          return;
        }
      } else {
        // 外部链接（http://、https://、mailto: 等）
          if (isCtrlOrCmd) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          setHoverLinkTooltip(null);
          openExternalLink(linkInfo.href);
          return;
        }
      }
    };

    // 链接悬停提示浮窗（展示 Ctrl+Click 操作指引并按目标元素去重）
    let lastHoverTarget: HTMLElement | null = null;
    const handleMouseMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target === lastHoverTarget) return;
      lastHoverTarget = target;

      if (!target || !editorContainer.contains(target)) {
        setHoverLinkTooltip(prev => (prev ? null : prev));
        return;
      }
      if (target.closest('.vditor-toolbar') || target.closest('.vditor-panel') || target.closest('.vditor-hint')) {
        setHoverLinkTooltip(prev => (prev ? null : prev));
        return;
      }

      if (target.tagName !== 'A' && !target.closest('a, [data-type="a"]')) {
        setHoverLinkTooltip(prev => (prev ? null : prev));
        return;
      }

      const linkInfo = extractLinkInfo(target);
      if (linkInfo && linkInfo.href) {
        const linkNode = (target.closest('a, [data-type="a"]') as HTMLElement) || target;
        const rect = linkNode.getBoundingClientRect();
        const tooltipX = Math.max(10, Math.min(window.innerWidth - 320, rect.left));
        const tooltipY = rect.bottom + 6;

        setHoverLinkTooltip({
          visible: true,
          x: tooltipX,
          y: tooltipY,
          href: linkInfo.href,
          text: linkInfo.text || linkInfo.href,
          isInternal: linkInfo.isInternal,
        });
      } else {
        setHoverLinkTooltip(prev => (prev ? null : prev));
      }
    };

    const handleMouseLeave = () => {
      lastHoverTarget = null;
      setHoverLinkTooltip(null);
    };

    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('scroll', handleScroll, true);

    const handleImageClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.vditor-toolbar') || target?.closest?.('.vditor-panel')) return;
      const img = target?.closest?.('img') as HTMLImageElement | null;
      if (img && editorContainer.contains(img)) {
        setSelectedImageEl(img);
      }
    };

    const handleImageDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const img = target?.closest?.('img') as HTMLImageElement | null;
      if (!img) return;
      const src = img.getAttribute('src');
      if (src) {
        e.preventDefault();
        e.stopPropagation();
        onPreviewImageRef.current?.(resolveImageSrcForDesktop(src));
      }
    };

    // 特殊图表块（Mermaid 等）交互保护：
    // 单击预览图仅拦截 Vditor 默认的展开 + scrollCenter 跳转，防止阅读时突然跳走丢失位置；
    // 双击预览图时在保持当前阅读锚点的前提下原地展开源码编辑。
    const findSpecialChartPreview = (target: EventTarget | null): {
      previewEl: HTMLElement;
      blockEl: HTMLElement;
    } | null => {
      if (!(target instanceof Element)) return null;
      if (target.closest('.vditor-copy, .vditor-panel, .vditor-toolbar, [data-type="code-block-info"]')) {
        return null;
      }
      const previewEl = target.closest('.vditor-ir__preview, .vditor-wysiwyg__preview') as HTMLElement | null;
      if (!previewEl) return null;
      const blockEl = previewEl.closest('[data-type="code-block"]') as HTMLElement | null;
      if (!blockEl || !editorContainer.contains(blockEl)) return null;
      if (!blockEl.classList.contains('mf-code-special')) return null;
      return { previewEl, blockEl };
    };

    const handleSpecialChartClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (!findSpecialChartPreview(e.target)) return;
      e.stopPropagation();
    };

    const handleSpecialChartDblClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      const found = findSpecialChartPreview(e.target);
      if (!found) return;
      const { blockEl } = found;
      e.preventDefault();
      e.stopPropagation();

      const resetEl = blockEl.closest('.vditor-reset') as HTMLElement | null;
      const beforeScrollTop = resetEl ? resetEl.scrollTop : 0;
      const beforeRectTop = blockEl.getBoundingClientRect().top;
      const resetRectTop = resetEl ? resetEl.getBoundingClientRect().top : 0;

      const isWysiwyg = blockEl.classList.contains('vditor-wysiwyg__block');
      let targetCode: HTMLElement | null = null;
      if (isWysiwyg) {
        const preEl = blockEl.querySelector(':scope > pre:first-child') as HTMLElement | null;
        if (preEl) {
          preEl.style.display = 'block';
          targetCode = preEl.querySelector('code');
        }
      } else {
        const irRoot = blockEl.closest('.vditor-ir');
        irRoot?.querySelectorAll('.vditor-ir__node--expand').forEach((node) => {
          if (node !== blockEl) node.classList.remove('vditor-ir__node--expand');
        });
        blockEl.classList.add('vditor-ir__node--expand');
        targetCode = blockEl.querySelector(':scope > pre.vditor-ir__marker--pre > code');
      }

      if (targetCode) {
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(targetCode);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        try {
          (targetCode.closest('[contenteditable="true"]') as HTMLElement | null)?.focus({ preventScroll: true });
        } catch {
          // 忽略不支持 preventScroll 的旧环境
        }
      }

      if (resetEl) {
        const desiredTop =
          beforeRectTop >= resetRectTop
            ? beforeScrollTop
            : Math.max(0, beforeScrollTop + (beforeRectTop - resetRectTop) - 24);
        resetEl.scrollTop = desiredTop;
        requestAnimationFrame(() => {
          resetEl.scrollTop = desiredTop;
        });
      }
    };

    // 当 Vditor 重绘 DOM 节点时仅对新增节点增量同步图片 alt 缩放尺寸与表格列宽元数据，避免 50万+ 字符文档全量扫描
    let imgSyncRaf: number | null = null;
    const pendingSyncRoots = new Set<HTMLElement>();
    const pendingSyncTables = new Set<HTMLTableElement>();
    const pendingSyncImgs = new Set<HTMLImageElement>();
    let needsFullSync = false;
    const scheduleImgSizeSync = (mutations?: MutationRecord[]) => {
      if (mutations && mutations.length > 0) {
        let hasRelevant = false;
        for (const m of mutations) {
          if (m.target instanceof HTMLElement && m.target.getAttribute('data-type') === 'html-block') {
            continue;
          }
          for (const node of Array.from(m.addedNodes)) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            const el = node as HTMLElement;
            if (el.getAttribute('data-mf-table-cols-meta') === 'true') continue;
            if (el.classList?.contains('vditor-reset')) {
              needsFullSync = true;
              hasRelevant = true;
            } else if (el.tagName === 'TABLE') {
              pendingSyncTables.add(el as HTMLTableElement);
              hasRelevant = true;
            } else if (el.tagName === 'IMG') {
              pendingSyncImgs.add(el as HTMLImageElement);
              hasRelevant = true;
            } else if (el.querySelector?.('img, table')) {
              pendingSyncRoots.add(el);
              hasRelevant = true;
            }
          }
        }
        if (!hasRelevant) return;
      } else {
        needsFullSync = true;
      }
      if (imgSyncRaf !== null) return;
      imgSyncRaf = requestAnimationFrame(() => {
        imgSyncRaf = null;
        if (needsFullSync) {
          needsFullSync = false;
          pendingSyncRoots.clear();
          pendingSyncTables.clear();
          pendingSyncImgs.clear();
          applyImageSizesInContainer(editorContainer);
          applyTableColumnWidthsInContainer(editorContainer);
          return;
        }
        pendingSyncTables.forEach((table) => {
          if (!table.isConnected) return;
          const meta = findPrecedingTableColsMeta(table);
          applyWidthsToTableElement(table, meta?.widths ?? null, meta?.totalWidthPx ?? null);
        });
        pendingSyncTables.clear();
        pendingSyncImgs.forEach((img) => {
          if (!img.isConnected) return;
          const { size } = parseImageSizeFromAlt(img.getAttribute('alt') || '');
          if (size) {
            img.style.width = size;
            img.style.height = 'auto';
            img.style.maxHeight = 'none';
            img.dataset.mfSize = size;
          } else if (!img.getAttribute('width') && img.dataset.mfSize) {
            img.style.width = '';
            img.style.height = '';
            img.style.maxHeight = '';
            delete img.dataset.mfSize;
          }
        });
        pendingSyncImgs.clear();
        pendingSyncRoots.forEach((root) => {
          if (!root.isConnected) return;
          applyImageSizesInContainer(root);
          applyTableColumnWidthsInContainer(root);
        });
        pendingSyncRoots.clear();
      });
    };
    const imgObserver = new MutationObserver(scheduleImgSizeSync);
    imgObserver.observe(editorContainer, { childList: true, subtree: true });

    const checkWikiTrigger = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) {
        setWikiMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType !== Node.TEXT_NODE || !editorContainer.contains(node)) {
        setWikiMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const beforeText = (node.textContent || '').slice(0, range.startOffset);
      const match = beforeText.match(/\[\[([^[\]\n]*)$/);
      if (!match || fileTreeRef.current.length === 0) {
        setWikiMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const rect = range.getBoundingClientRect();
      setWikiMenu(prev => ({
        isOpen: true,
        position: { top: (rect.bottom || 120) + 6, left: rect.left || 280 },
        query: match[1] || '',
        activeIndex: prev.query === (match[1] || '') ? prev.activeIndex : 0,
      }));
    };

    const insertSelectedWikiNote = (noteTitle: string) => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        const before = text.slice(0, range.startOffset);
        const match = before.match(/\[\[([^[\]\n]*)$/);
        if (match && match.index !== undefined) {
          const replaceRange = document.createRange();
          replaceRange.setStart(node, match.index);
          replaceRange.setEnd(node, range.startOffset);
          sel.removeAllRanges();
          sel.addRange(replaceRange);
          const snippet = `[[${noteTitle}]]`;
          const ok = document.execCommand('insertText', false, snippet);
          if (!ok && vditorInstance.current) {
            vditorInstance.current.insertValue(snippet);
          }
          if (vditorInstance.current) {
            scheduleDeferredFullSync(false);
          }
        }
      }
      setWikiMenu(prev => ({ ...prev, isOpen: false }));
    };

    const handleWikiKeyDown = (e: KeyboardEvent) => {
      const wm = wikiMenuRef.current;
      if (!wm.isOpen) return;
      const notes = flattenMarkdownNotes(fileTreeRef.current);
      const q = wm.query.trim().toLowerCase();
      const filtered = q
        ? notes.filter(n => n.name.toLowerCase().includes(q) || n.relPath.toLowerCase().includes(q)).slice(0, 12)
        : notes.slice(0, 12);

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setWikiMenu(prev => ({ ...prev, isOpen: false }));
      } else if (e.key === 'ArrowDown' && filtered.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setWikiMenu(prev => ({ ...prev, activeIndex: (prev.activeIndex + 1) % filtered.length }));
      } else if (e.key === 'ArrowUp' && filtered.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setWikiMenu(prev => ({ ...prev, activeIndex: (prev.activeIndex - 1 + filtered.length) % filtered.length }));
      } else if ((e.key === 'Enter' || e.key === 'Tab') && filtered.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const chosen = filtered[Math.min(wm.activeIndex, filtered.length - 1)];
        if (chosen) insertSelectedWikiNote(chosen.name);
      }
    };

    const checkSlashCmdTrigger = () => {
      if (currentModeRef.current === 'source') {
        setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) {
        setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType !== Node.TEXT_NODE || !editorContainer.contains(node)) {
        setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const el = node.parentElement;
      // 注意：Vditor 的 .vditor-reset 根节点本身就是 <pre>，必须排除以免误拦截正文段落
      if (el?.closest('pre:not(.vditor-reset), code, .vditor-sv, .vditor-ir__marker--pre')) {
        setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const beforeText = (node.textContent || '').slice(0, range.startOffset);
      // 仅在行首或空白/零宽空格后触发 `/关键词`，避免网址 (https://) 或路径误触发
      const match = beforeText.match(/(?:^|[\s\u200b])\/([a-zA-Z0-9_\u4e00-\u9fa5-]*)$/);
      if (!match) {
        setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        return;
      }
      const rect = range.getBoundingClientRect();
      const query = match[1] || '';
      setSlashCmdMenu(prev => ({
        isOpen: true,
        position: { top: (rect.bottom || 120) + 6, left: rect.left || 280 },
        query,
        activeIndex: prev.query === query ? prev.activeIndex : 0,
      }));
    };

    const insertSlashItemAtCaret = (item: SlashItem) => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const node = range.startContainer;
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || '';
          const before = text.slice(0, range.startOffset);
          const match = before.match(/(?:^|[\s\u200b])(\/[a-zA-Z0-9_\u4e00-\u9fa5-]*)$/);
          if (match && match[1]) {
            const startOffset = before.length - match[1].length;
            const replaceRange = document.createRange();
            replaceRange.setStart(node, startOffset);
            replaceRange.setEnd(node, range.startOffset);
            sel.removeAllRanges();
            sel.addRange(replaceRange);
            document.execCommand('delete', false);
          }
        }
      }
      if (vditorInstance.current) {
        vditorInstance.current.insertValue(item.getTemplate());
        scheduleDeferredFullSync(false);
      }
      setSlashCmdMenu(prev => ({ ...prev, isOpen: false }));
    };

    const handleSlashCmdKeyDown = (e: KeyboardEvent) => {
      const sm = slashCmdMenuRef.current;
      if (!sm.isOpen) return;
      const filtered = filterSlashItems(sm.query);

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSlashCmdMenu(prev => ({ ...prev, isOpen: false }));
      } else if (e.key === 'ArrowDown' && filtered.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setSlashCmdMenu(prev => ({ ...prev, activeIndex: (prev.activeIndex + 1) % filtered.length }));
      } else if (e.key === 'ArrowUp' && filtered.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        setSlashCmdMenu(prev => ({ ...prev, activeIndex: (prev.activeIndex - 1 + filtered.length) % filtered.length }));
      } else if ((e.key === 'Enter' || e.key === 'Tab') && filtered.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const chosen = filtered[Math.min(sm.activeIndex, filtered.length - 1)];
        if (chosen) insertSlashItemAtCaret(chosen);
      }
    };

    const handleKeyUpForWiki = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') {
        return;
      }
      requestAnimationFrame(() => {
        checkWikiTrigger();
        if (!wikiMenuRef.current.isOpen) {
          checkSlashCmdTrigger();
        } else {
          setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
        }
      });
    };

    const handleCloseTriggersOnClickOrBlur = () => {
      setWikiMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      setSlashCmdMenu(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev));
    };

    const handleWheelZoom = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (!isActiveRef.current) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      window.dispatchEvent(new CustomEvent('markforge-editor-zoom', { detail: { delta } }));
    };

    editorContainer.addEventListener('focusin', handleFocusOrInput, true);
    editorContainer.addEventListener('input', handleFocusOrInput, true);
    editorContainer.addEventListener('keyup', handleKeyUpForWiki, true);
    editorContainer.addEventListener('keydown', handleWikiKeyDown, true);
    editorContainer.addEventListener('keydown', handleSlashCmdKeyDown, true);
    editorContainer.addEventListener('wheel', handleWheelZoom, { passive: false });
    editorContainer.addEventListener('mousedown', handleCloseTriggersOnClickOrBlur, true);
    editorContainer.addEventListener('click', handleSpecialChartClick, true);
    editorContainer.addEventListener('dblclick', handleSpecialChartDblClick, true);
    editorContainer.addEventListener('click', handleEditorLinkClick, true);
    editorContainer.addEventListener('click', handleImageClick, true);
    editorContainer.addEventListener('dblclick', handleImageDblClick, true);
    editorContainer.addEventListener('mousemove', handleMouseMove, { passive: true });
    editorContainer.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('mousedown', handleMouseDownCapture, true);
    window.addEventListener('click', handleClickCapture, true);
    window.addEventListener('keydown', handleKeyDownCapture, true);
    window.addEventListener('click', handleOutsideClick, false);

    return () => {
      if (selRafId !== null) cancelAnimationFrame(selRafId);
      if (imgSyncRaf !== null) cancelAnimationFrame(imgSyncRaf);
      imgObserver.disconnect();
      observer?.disconnect();
      window.removeEventListener('markforge-set-editor-mode', handleSetEditorModeEvent);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('markforge-table-action', handleCustomTableAction);
      window.removeEventListener('markforge-heading-action', handleCustomHeadingAction);
      window.removeEventListener('markforge-format-action', handleCustomFormatAction);
      document.removeEventListener('selectionchange', scheduleSelectionUpdate);
      editorContainer.removeEventListener('focusin', handleFocusOrInput, true);
      editorContainer.removeEventListener('input', handleFocusOrInput, true);
      editorContainer.removeEventListener('keyup', handleKeyUpForWiki, true);
      editorContainer.removeEventListener('keydown', handleWikiKeyDown, true);
      editorContainer.removeEventListener('keydown', handleSlashCmdKeyDown, true);
      editorContainer.removeEventListener('wheel', handleWheelZoom);
      editorContainer.removeEventListener('mousedown', handleCloseTriggersOnClickOrBlur, true);
      editorContainer.removeEventListener('click', handleSpecialChartClick, true);
      editorContainer.removeEventListener('dblclick', handleSpecialChartDblClick, true);
      editorContainer.removeEventListener('click', handleEditorLinkClick, true);
      editorContainer.removeEventListener('click', handleImageClick, true);
      editorContainer.removeEventListener('dblclick', handleImageDblClick, true);
      editorContainer.removeEventListener('mousemove', handleMouseMove);
      editorContainer.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('mousedown', handleMouseDownCapture, true);
      window.removeEventListener('click', handleClickCapture, true);
      window.removeEventListener('keydown', handleKeyDownCapture, true);
      window.removeEventListener('click', handleOutsideClick, false);
    };
  }, [isReady]);

  // 点击外部或按 ESC 时关闭斜杠快捷插块菜单
  useEffect(() => {
    if (!showSlashMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (slashMenuRef.current && !slashMenuRef.current.contains(e.target as Node)) {
        setShowSlashMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSlashMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, [showSlashMenu]);

  useFocusAndTypewriter(editorRef, isReady && isActive, isTypewriterMode, isFocusMode);
  useCodeBlockSync(editorRef, isReady, theme, themeStyle, isActive);

  // 当激活块滑出可视区或块顶部滚过编辑区上沿时自动隐藏所有块级浮动工具栏
  useEffect(() => {
    const targetOwner = (tableContext.inTable ? tableContext.table : null) || activeBlockOwner;
    if (!isReady || !targetOwner || !targetOwner.isConnected) {
      setIsBlockInViewport(true);
      setIsBlockTopClipped(false);
      return;
    }

    const scrollRoot = getActiveEditorReset();
    const panelOwner =
      (targetOwner.closest?.(
        '[data-block="0"], blockquote, ul, ol, table, .vditor-wysiwyg__block, [data-type="code-block"], [data-type="math-block"], [data-type="html-block"], [data-type="yaml-front-matter"], [data-type="footnotes-block"]'
      ) as HTMLElement | null) || targetOwner;

    const updateVisibility = () => {
      const rootRect = scrollRoot?.getBoundingClientRect();
      const ownerRect = targetOwner.getBoundingClientRect();
      const panelRect = panelOwner === targetOwner ? ownerRect : panelOwner.getBoundingClientRect();
      const topBound = rootRect ? rootRect.top : 0;
      const bottomBound = rootRect ? rootRect.bottom : window.innerHeight;
      const visible = ownerRect.bottom > topBound + 4 && ownerRect.top < bottomBound - 4;
      const topClipped = panelRect.top < topBound + 8;
      setIsBlockInViewport(prev => (prev === visible ? prev : visible));
      setIsBlockTopClipped(prev => (prev === topClipped ? prev : topClipped));
      if (!visible) setShowTablePopover(false);
    };

    updateVisibility();

    let rafId: number | null = null;
    const scheduleVisibilityCheck = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updateVisibility();
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (!entry.isIntersecting) {
          setIsBlockInViewport(false);
          setShowTablePopover(false);
        } else {
          updateVisibility();
        }
      },
      { root: scrollRoot || null, threshold: 0 }
    );

    io.observe(targetOwner);

    const scrollTargets: EventTarget[] = [window];
    if (scrollRoot) scrollTargets.push(scrollRoot);
    const container = editorRef.current;
    const wysiwygRoot = container?.querySelector('.vditor-wysiwyg');
    const irRoot = container?.querySelector('.vditor-ir');
    if (wysiwygRoot && wysiwygRoot !== scrollRoot) scrollTargets.push(wysiwygRoot);
    if (irRoot && irRoot !== scrollRoot) scrollTargets.push(irRoot);

    scrollTargets.forEach(t => t.addEventListener('scroll', scheduleVisibilityCheck, { passive: true }));
    window.addEventListener('resize', scheduleVisibilityCheck, { passive: true });

    return () => {
      io.disconnect();
      scrollTargets.forEach(t => t.removeEventListener('scroll', scheduleVisibilityCheck));
      window.removeEventListener('resize', scheduleVisibilityCheck);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isReady, tableContext.inTable, tableContext.table, activeBlockOwner, getActiveEditorReset]);

  const handleCommitImageSize = useCallback((img: HTMLImageElement, nextSize: string | null) => {
    const vd = vditorInstance.current;
    if (!vd) return;
    const prevAlt = img.getAttribute('alt') || '';
    const nextAlt = formatAltWithSize(prevAlt, nextSize);

    img.setAttribute('alt', nextAlt);
    const irNode = img.closest('.vditor-ir__node[data-type="img"]');
    if (irNode) {
      const brackets = irNode.querySelectorAll('.vditor-ir__marker--bracket');
      if (brackets.length >= 2) {
        brackets[1].textContent = nextAlt;
      }
    }

    if (nextSize) {
      img.style.width = nextSize;
      img.style.height = 'auto';
      img.style.maxHeight = 'none';
      img.dataset.mfSize = nextSize;
    } else {
      img.style.width = '';
      img.style.height = '';
      img.style.maxHeight = '';
      delete img.dataset.mfSize;
    }

    const internalVd = (vd as any)?.vditor;
    if (img.closest('.vditor-preview')) {
      const src = img.getAttribute('src') || '';
      if (src) {
        const escapedSrc = src.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
        const mdRegex = new RegExp(`!\\[(.*?)\\]\\(${escapedSrc}\\)`, 'g');
        const updated = vd.getValue().replace(mdRegex, (_m, a) => `![${formatAltWithSize(a, nextSize)}](${src})`);
        vd.setValue(updated);
        lastEmittedValueRef.current = updated;
        onChangeRef.current(updated);
        analyzeContent(updated);
        return;
      }
    }

    scheduleDeferredFullSync(true);
  }, [analyzeContent, scheduleDeferredFullSync]);

  const handleCommitTableCols = useCallback(() => {
    const vd = vditorInstance.current;
    if (!vd) return;
    if (tableCommitTimerRef.current) clearTimeout(tableCommitTimerRef.current);
    tableCommitTimerRef.current = setTimeout(() => {
      tableCommitTimerRef.current = null;
      const curVd = vditorInstance.current;
      if (!curVd) return;
      const val = curVd.getValue();
      lastEmittedValueRef.current = val;
      onChangeRef.current(val);
      const internalVd = (curVd as any)?.vditor;
      if (internalVd?.undo) {
        internalVd.undo.addToUndoStack(internalVd);
      }
      if (tableStatsTimerRef.current) clearTimeout(tableStatsTimerRef.current);
      tableStatsTimerRef.current = setTimeout(() => {
        tableStatsTimerRef.current = null;
        analyzeContent(val);
      }, val.length > 50000 ? 300 : 0);
    }, 60);
  }, [analyzeContent]);

  const handleSelectWysiwygBadgeLang = useCallback((lang: string, blockEl: HTMLElement | null) => {
    const editorContainer = editorRef.current;
    const vdInst = vditorInstance.current;
    if (!editorContainer || !vdInst || !blockEl) return;

    const cleanLang = lang.trim().toLowerCase() || 'text';
    const preEl = blockEl.querySelector('pre.vditor-wysiwyg__pre') as HTMLElement | null;
    const isExpanded = preEl ? preEl.style.display === 'block' || window.getComputedStyle(preEl).display !== 'none' : false;
    const activeLangInput = isExpanded
      ? (editorContainer.querySelector('.vditor-wysiwyg .vditor-panel--none input.vditor-input') as HTMLInputElement | null)
      : null;

    if (!updateWysiwygCodeBlockDomLang(editorContainer, blockEl, cleanLang, activeLangInput, isExpanded)) {
      return;
    }

    const internalVd = (vdInst as any)?.vditor;
    if (internalVd?.hint) {
      internalVd.hint.recentLanguage = cleanLang;
    }
    scheduleDeferredFullSync(true);
  }, [scheduleDeferredFullSync]);

  const insertText = (template: string) => {
    if (!vditorInstance.current) return;
    vditorInstance.current.insertValue(template);
    setShowSlashMenu(false);
  };

  const hasFloatingOwner = Boolean((tableContext.inTable && tableContext.table) || activeBlockOwner);
  const hideVditorPanel = hasFloatingOwner && (!isBlockInViewport || isBlockTopClipped);
  const hideTablePill = hasFloatingOwner && !isBlockInViewport;

  const wikiFilteredItems = React.useMemo(() => {
    if (!wikiMenu.isOpen) return [];
    const notes = flattenMarkdownNotes(fileTree);
    const q = wikiMenu.query.trim().toLowerCase();
    return q
      ? notes.filter(n => n.name.toLowerCase().includes(q) || n.relPath.toLowerCase().includes(q)).slice(0, 12)
      : notes.slice(0, 12);
  }, [wikiMenu.isOpen, wikiMenu.query, fileTree]);

  const slashFilteredItems = React.useMemo(() => {
    if (!slashCmdMenu.isOpen) return [];
    return filterSlashItems(slashCmdMenu.query);
  }, [slashCmdMenu.isOpen, slashCmdMenu.query]);

  const insertSlashItemFromPopover = (item: SlashItem) => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        const before = text.slice(0, range.startOffset);
        const match = before.match(/(?:^|\s)(\/[a-zA-Z0-9_\u4e00-\u9fa5-]*)$/);
        if (match && match[1]) {
          const startOffset = before.length - match[1].length;
          const replaceRange = document.createRange();
          replaceRange.setStart(node, startOffset);
          replaceRange.setEnd(node, range.startOffset);
          sel.removeAllRanges();
          sel.addRange(replaceRange);
          document.execCommand('delete', false);
        }
      }
    }
    if (vditorInstance.current) {
      vditorInstance.current.insertValue(item.getTemplate());
      scheduleDeferredFullSync(false);
    }
    setSlashCmdMenu(prev => ({ ...prev, isOpen: false }));
  };

  const insertWikiNoteFromMenu = (noteTitle: string) => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        const before = text.slice(0, range.startOffset);
        const match = before.match(/\[\[([^[\]\n]*)$/);
        if (match && match.index !== undefined) {
          const replaceRange = document.createRange();
          replaceRange.setStart(node, match.index);
          replaceRange.setEnd(node, range.startOffset);
          sel.removeAllRanges();
          sel.addRange(replaceRange);
          document.execCommand('insertText', false, `[[${noteTitle}]]`);
          if (vditorInstance.current) {
            scheduleDeferredFullSync(false);
          }
        }
      }
    }
    setWikiMenu(prev => ({ ...prev, isOpen: false }));
  };

  return (
    <div className={`relative flex-1 h-full w-full flex flex-col bg-[var(--bg-canvas)] overflow-hidden min-h-0 ${
      isTypewriterMode ? 'typewriter-mode-active' : ''
    } ${isFocusMode ? 'focus-mode-active' : ''} ${hideVditorPanel ? 'mf-hide-floating-panel' : ''} ${
      selectedImageEl ? 'mf-image-selected' : ''
    }`}>
      <div ref={editorRef} className="flex-1 w-full h-full min-h-0" />

      {!isReady && (value?.length || 0) > 80000 && (
        <div
          className="absolute inset-0 z-20 flex flex-col bg-[var(--bg-canvas)] px-10 py-8 pointer-events-none select-none"
          aria-live="polite"
        >
          <div className="flex items-center gap-2.5 mb-6 text-xs text-[var(--text-muted)]">
            <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
            <span>正在渲染大文档（{(value?.length || 0).toLocaleString()} 字符）…</span>
          </div>
          <div className="space-y-4 max-w-4xl animate-pulse">
            <div className="h-7 w-2/5 rounded-md bg-[var(--bg-hover)]" />
            <div className="h-4 w-full rounded bg-[var(--bg-hover)]" />
            <div className="h-4 w-11/12 rounded bg-[var(--bg-hover)]" />
            <div className="h-4 w-4/5 rounded bg-[var(--bg-hover)]" />
            <div className="h-28 w-full rounded-lg bg-[var(--bg-hover)] mt-6" />
            <div className="h-5 w-1/3 rounded-md bg-[var(--bg-hover)] mt-6" />
            <div className="h-4 w-full rounded bg-[var(--bg-hover)]" />
            <div className="h-4 w-5/6 rounded bg-[var(--bg-hover)]" />
            <div className="h-4 w-2/3 rounded bg-[var(--bg-hover)]" />
          </div>
        </div>
      )}

      <EditorFindBar
        isOpen={findBarState.isOpen}
        onClose={closeFindBar}
        initialQuery={findBarState.initialQuery}
        showReplaceInitially={findBarState.showReplace}
        focusTrigger={findBarState.focusTrigger}
        contentVersion={value}
        getEditorContainer={getActiveEditorReset}
        onReplaceAll={handleReplaceAllInEditor}
        onSyncAfterReplace={handleSyncAfterReplace}
      />

      {!hideTablePill && (
        <TableQuickPill
          tableContext={tableContext}
          onAction={(action) => executeTableAction(action)}
          onToggleToolbox={() => {
            setTableAnchorPos(getTableAnchorPos());
            setShowTablePopover(prev => !prev);
          }}
        />
      )}

      <TableGridPicker
        isOpen={showGridPicker}
        onClose={() => setShowGridPicker(false)}
        anchorPosition={tableAnchorPos}
        onInsert={(rows, cols) => executeTableAction('insert-table', { rows, cols })}
      />

      <TableToolbarPopover
        isOpen={showTablePopover}
        onClose={() => setShowTablePopover(false)}
        context={tableContext}
        anchorPosition={tableAnchorPos}
        onAction={(action, payload) => executeTableAction(action, payload)}
      />

      {contextMenu && (
        <ContextMenu
          isOpen={contextMenu.isOpen}
          onClose={() => setContextMenu(null)}
          x={contextMenu.x}
          y={contextMenu.y}
          selectedText={contextMenu.selectedText}
          hasSelection={contextMenu.hasSelection}
          isInTable={contextMenu.isInTable}
          tableContext={contextMenu.tableContext}
          targetLink={contextMenu.targetLink}
          targetImage={contextMenu.targetImage}
          onExecuteCommand={handleExecuteContextMenuCommand}
        />
      )}

      <LinkHoverTooltip tooltip={hoverLinkTooltip} />

      <WikiLinkAutocomplete
        isOpen={wikiMenu.isOpen}
        position={wikiMenu.position}
        query={wikiMenu.query}
        items={wikiFilteredItems}
        activeIndex={wikiMenu.activeIndex}
        onSelect={insertWikiNoteFromMenu}
      />

      <SlashCommandPopover
        isOpen={slashCmdMenu.isOpen}
        position={slashCmdMenu.position}
        query={slashCmdMenu.query}
        items={slashFilteredItems}
        activeIndex={slashCmdMenu.activeIndex}
        onSelect={insertSlashItemFromPopover}
      />

      <ImageResizeOverlay
        targetImg={selectedImageEl}
        editorContainer={editorRef.current}
        onCommitSize={handleCommitImageSize}
        onPreviewImage={(img) => {
          const src = img.getAttribute('src');
          if (src) onPreviewImageRef.current?.(resolveImageSrcForDesktop(src));
        }}
        onClear={() => setSelectedImageEl(null)}
      />

      <TableColumnResizeOverlay
        editorRef={editorRef}
        isReady={isReady && isActive}
        editorMode={editorMode}
        onCommitTableCols={handleCommitTableCols}
      />

      <TableHorizontalScrollOverlay
        editorRef={editorRef}
        isReady={isReady}
        isActive={isActive}
        editorMode={editorMode}
      />

      <EditorVerticalScrollOverlay
        editorRef={editorRef}
        isReady={isReady}
        isActive={isActive}
        editorMode={editorMode}
      />

      <SlashInsertMenu
        menuRef={slashMenuRef}
        isOpen={showSlashMenu}
        onToggle={() => setShowSlashMenu(prev => !prev)}
        onInsert={insertText}
      />

      <CodeLangPickerPopover
        state={codeLangPicker}
        onSelect={handleSelectWysiwygBadgeLang}
        onClose={() => setCodeLangPicker(prev => (prev.isOpen ? { ...prev, isOpen: false } : prev))}
      />
    </div>
  );
};
