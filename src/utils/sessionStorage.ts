/**
 * @file src/utils/sessionStorage.ts
 * @description 管理本地工作区会话现场记忆、未保存草稿缓存及最近打开文件历史（含容量保护）
 * @module 会话持久化模块
 */
import type { EditorMode } from '../components/Editor';

const SESSION_STORAGE_KEY = 'markforge-session-v1';
const MAX_DRAFT_CHARS = 500_000;
const MAX_RECENT_FILES = 12;

export interface PersistedTab {
  id: string;
  name: string;
  path?: string;
  content?: string;
  isDirty?: boolean;
}

export interface RecentFileEntry {
  path: string;
  name: string;
  openedAt: number;
}

export interface SessionSnapshot {
  version: 1;
  folderPath: string | null;
  activeTabId: string;
  sidebarOpen: boolean;
  editorMode: EditorMode;
  tabs: PersistedTab[];
  recentFiles: RecentFileEntry[];
}

/**
 * 将文件路径去重并置顶加入最近打开历史列表（受最大保留条数限制）
 */
export function addRecentFile(list: RecentFileEntry[], filePath: string): RecentFileEntry[] {
  const clean = filePath.trim();
  if (!clean) return list;
  const name = clean.split(/[/\\]/).pop() || clean;
  const norm = clean.toLowerCase();
  const filtered = list.filter(item => item.path.toLowerCase() !== norm);
  return [{ path: clean, name, openedAt: Date.now() }, ...filtered].slice(0, MAX_RECENT_FILES);
}

/**
 * 将当前工作区目录、打开的标签页、草稿内容与最近文件快照持久化至 localStorage
 */
export function saveSessionSnapshot(snapshot: SessionSnapshot): void {
  try {
    const compactTabs: PersistedTab[] = snapshot.tabs.map(tab => {
      const shouldKeepContent = !tab.path || Boolean(tab.isDirty);
      return {
        id: tab.id,
        name: tab.name,
        path: tab.path,
        isDirty: Boolean(tab.isDirty),
        content:
          shouldKeepContent && typeof tab.content === 'string' && tab.content.length <= MAX_DRAFT_CHARS
            ? tab.content
            : undefined,
      };
    });

    const payload: SessionSnapshot = {
      ...snapshot,
      version: 1,
      tabs: compactTabs,
      recentFiles: snapshot.recentFiles.slice(0, MAX_RECENT_FILES),
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    console.warn('Failed to save session snapshot:', err);
  }
}

/**
 * 从 localStorage 读取并校验上一次保存的工作区会话快照
 */
export function loadSessionSnapshot(): SessionSnapshot | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionSnapshot>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tabs)) return null;
    return {
      version: 1,
      folderPath: typeof parsed.folderPath === 'string' ? parsed.folderPath : null,
      activeTabId: typeof parsed.activeTabId === 'string' ? parsed.activeTabId : '',
      sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : true,
      editorMode:
        parsed.editorMode === 'ir' ||
        parsed.editorMode === 'wysiwyg' ||
        parsed.editorMode === 'source' ||
        parsed.editorMode === 'split'
          ? parsed.editorMode
          : 'wysiwyg',
      tabs: parsed.tabs.filter(t => t && typeof t.id === 'string' && typeof t.name === 'string'),
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles : [],
    };
  } catch {
    return null;
  }
}
