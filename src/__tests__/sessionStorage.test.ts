import { beforeEach, describe, expect, it } from 'vitest';
import { addRecentFile, loadSessionSnapshot, saveSessionSnapshot } from '../utils/sessionStorage';

describe('sessionStorage helpers', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    };
  });

  it('deduplicates recent files case-insensitively and preserves latest order', () => {
    let list = addRecentFile([], 'D:\\Notes\\a.md');
    list = addRecentFile(list, 'D:\\Notes\\b.md');
    list = addRecentFile(list, 'd:\\notes\\a.md');
    expect(list.map(i => i.path)).toEqual(['d:\\notes\\a.md', 'D:\\Notes\\b.md']);
  });

  it('persists dirty/untitled drafts while omitting clean disk file payloads', () => {
    saveSessionSnapshot({
      version: 1,
      folderPath: 'D:\\Notes',
      activeTabId: 'tab-2',
      sidebarOpen: true,
      editorMode: 'ir',
      recentFiles: [{ path: 'D:\\Notes\\clean.md', name: 'clean.md', openedAt: 1 }],
      tabs: [
        { id: 'tab-1', name: 'clean.md', path: 'D:\\Notes\\clean.md', content: 'huge disk text', isDirty: false },
        { id: 'tab-2', name: 'draft.md', content: 'unsaved draft', isDirty: true },
      ],
    });

    const loaded = loadSessionSnapshot();
    expect(loaded).not.toBeNull();
    expect(loaded?.folderPath).toBe('D:\\Notes');
    expect(loaded?.editorMode).toBe('ir');
    expect(loaded?.tabs[0].content).toBeUndefined();
    expect(loaded?.tabs[1].content).toBe('unsaved draft');
    expect(loaded?.tabs[1].isDirty).toBe(true);
  });
});
