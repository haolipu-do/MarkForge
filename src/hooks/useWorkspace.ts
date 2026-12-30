/**
 * @file src/hooks/useWorkspace.ts
 * @description 管理本地知识库工作区根目录、文件目录树刷新及新建/重命名/删除文件弹窗交互逻辑
 * @module 工作区与文件树 Hook
 */
import { useState, useCallback, Dispatch, SetStateAction } from 'react';
import { FileActionMode } from '../components/FileActionModal';
import { TabItem } from '../components/Tabs';
import { FileItem } from '../types/electron';

interface FileActionState {
  isOpen: boolean;
  mode: FileActionMode;
  targetPath: string;
  defaultName?: string;
  itemType?: 'file' | 'folder';
  createScope?: 'disk' | 'tab';
}

interface UseWorkspaceOptions {
  openFileByPath: (filePath: string) => Promise<void>;
  onPreviewImage?: (imagePath: string) => void;
  setTabs: Dispatch<SetStateAction<TabItem[]>>;
  setSidebarOpen: Dispatch<SetStateAction<boolean>>;
  onCreateTab?: (fileName: string) => void;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico)$/i;
const FILE_EXT_RE = /\.(md|markdown|txt|log|json|png|jpe?g|gif|svg|webp|bmp|ico)$/i;

/**
 * 规范化文件或目录路径（统一正斜杠、去除末尾斜杠并转为小写以便跨平台比较）
 */
export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * 判断候选路径是否与目标目录路径相同或位于其子层级内
 */
export function isSameOrChildPath(candidate: string, target: string): boolean {
  const c = normalizePath(candidate);
  const t = normalizePath(target);
  return c === t || c.startsWith(t + '/');
}

/**
 * 在目录重命名后将子路径前缀重映射为新的目录前缀
 */
export function remapPathPrefix(candidate: string, oldPrefix: string, newPrefix: string): string {
  const sep = oldPrefix.includes('\\') ? '\\' : '/';
  const normOld = normalizePath(oldPrefix);
  const normCand = normalizePath(candidate);
  if (normCand === normOld) return newPrefix;
  if (normCand.startsWith(normOld + '/')) {
    const rel = candidate.slice(oldPrefix.length).replace(/^[/\\]+/, '');
    return newPrefix.replace(/[/\\]+$/, '') + sep + rel;
  }
  return candidate;
}

/**
 * 递归将懒加载获得的子节点挂载到文件树中指定目录节点下
 */
export function attachChildrenToNode(items: FileItem[], dirPath: string, children: FileItem[]): FileItem[] {
  const targetNorm = normalizePath(dirPath);
  return items.map(item => {
    if (!item.isDirectory) return item;
    if (normalizePath(item.path) === targetNorm) {
      return { ...item, children };
    }
    if (item.children) {
      return { ...item, children: attachChildrenToNode(item.children, dirPath, children) };
    }
    return item;
  });
}

/**
 * 管理本地知识库目录状态、文件树懒加载更新与文件增删改弹窗状态。
 */
export function useWorkspace({ openFileByPath, onPreviewImage, setTabs, setSidebarOpen, onCreateTab }: UseWorkspaceOptions) {
  const [folderPath, setFolderPath] = useState<string | null>(null);
  const [fileTree, setFileTree] = useState<FileItem[]>([]);
  const [fileActionState, setFileActionState] = useState<FileActionState>({
    isOpen: false,
    mode: 'create-file',
    targetPath: '',
  });

  const handleRefreshFolder = useCallback(async () => {
    if (!folderPath) return;
    const items = await window.electronAPI?.readDir(folderPath);
    if (items) setFileTree(items);
  }, [folderPath]);

  const handleLoadFolderChildren = useCallback(async (dirPath: string) => {
    const children = await window.electronAPI?.readDir(dirPath);
    if (children) {
      setFileTree(prev => attachChildrenToNode(prev, dirPath, children));
    }
  }, []);

  const handleOpenFolder = useCallback(async () => {
    const res = await window.electronAPI?.openFolder();
    if (res) {
      setFolderPath(res.folderPath);
      setFileTree(res.tree);
      setSidebarOpen(true);
    }
  }, [setSidebarOpen]);

  const handleSwitchFolder = useCallback(async (dirPath: string) => {
    if (!dirPath || !window.electronAPI?.readDir) return;
    try {
      const tree = await window.electronAPI.readDir(dirPath);
      if (tree) {
        setFolderPath(dirPath);
        setFileTree(tree);
        setSidebarOpen(true);
      }
    } catch (err) {
      console.error('Switch folder failed:', err);
    }
  }, [setSidebarOpen]);

  const handleMoveItem = useCallback(async (srcPath: string, destDir: string) => {
    if (!window.electronAPI?.moveItem) return;
    const res = await window.electronAPI.moveItem(srcPath, destDir);
    if (!res?.ok || !res.newPath) {
      if (res?.error && res.error !== '已在当前目录中') {
        alert(res.error);
      }
      return;
    }
    const movedPath = res.newPath;
    setTabs(prev =>
      prev.map(t => {
        if (!t.path || !isSameOrChildPath(t.path, srcPath)) return t;
        return {
          ...t,
          path: remapPathPrefix(t.path, srcPath, movedPath),
        };
      })
    );
    await handleRefreshFolder();
  }, [handleRefreshFolder, setTabs]);

  const handleOpenFileFromTree = useCallback(
    async (filePath: string, _fileName?: string) => {
      if (IMAGE_EXT_RE.test(filePath)) {
        onPreviewImage?.(filePath);
        return;
      }
      await openFileByPath(filePath);
    },
    [openFileByPath, onPreviewImage]
  );

  const handleCreateFileInFolder = useCallback((dirPath: string) => {
    setFileActionState({
      isOpen: true,
      mode: 'create-file',
      targetPath: dirPath || folderPath || '',
      defaultName: '新建文档.md',
      itemType: 'file',
      createScope: 'disk',
    });
  }, [folderPath]);

  /**
   * 弹出新建文档窗口，支持自由选择 .md / .txt 格式并输入文件名创建新标签页
   */
  const handleOpenNewDocModal = useCallback(() => {
    setFileActionState({
      isOpen: true,
      mode: 'create-file',
      targetPath: '',
      defaultName: '新建文档.md',
      itemType: 'file',
      createScope: 'tab',
    });
  }, []);

  const handleCreateFolderInDir = useCallback((dirPath: string) => {
    setFileActionState({
      isOpen: true,
      mode: 'create-folder',
      targetPath: dirPath || folderPath || '',
      defaultName: '新建文件夹',
      itemType: 'folder',
    });
  }, [folderPath]);

  const handleDeleteItem = useCallback((itemPath: string) => {
    const name = itemPath.split(/[/\\]/).pop() || '该项目';
    setFileActionState({
      isOpen: true,
      mode: 'delete',
      targetPath: itemPath,
      defaultName: name,
      itemType: FILE_EXT_RE.test(name) ? 'file' : 'folder',
    });
  }, []);

  const handleRenameItem = useCallback((oldPath: string, oldName: string) => {
    setFileActionState({
      isOpen: true,
      mode: 'rename',
      targetPath: oldPath,
      defaultName: oldName,
      itemType: FILE_EXT_RE.test(oldName) ? 'file' : 'folder',
    });
  }, []);

  const handleFileActionConfirm = useCallback(async (name: string) => {
    const { mode, targetPath, createScope } = fileActionState;
    setFileActionState(prev => ({ ...prev, isOpen: false }));

    try {
      const sanitized = name.replace(/[\\/:*?"<>|]/g, '_');
      if (mode === 'create-file') {
        if (createScope === 'tab' || !targetPath) {
          onCreateTab?.(sanitized);
          return;
        }
        const res = await window.electronAPI?.createFile(targetPath, sanitized);
        if (res) {
          await handleOpenFileFromTree(res.path, res.name);
          await handleRefreshFolder();
        }
      } else if (mode === 'create-folder') {
        await window.electronAPI?.createDirectory(targetPath, sanitized);
        await handleRefreshFolder();
      } else if (mode === 'rename') {
        const newPath = await window.electronAPI?.renameItem(targetPath, sanitized);
        if (newPath) {
          setTabs(prev =>
            prev.map(t => {
              if (!t.path || !isSameOrChildPath(t.path, targetPath)) return t;
              const isExact = normalizePath(t.path) === normalizePath(targetPath);
              return {
                ...t,
                path: remapPathPrefix(t.path, targetPath, newPath),
                name: isExact ? sanitized : t.name,
              };
            })
          );
          await handleRefreshFolder();
        }
      } else if (mode === 'delete') {
        await window.electronAPI?.deleteItem(targetPath);
        setTabs(prev => prev.filter(t => !t.path || !isSameOrChildPath(t.path, targetPath)));
        await handleRefreshFolder();
      }
    } catch (err) {
      console.error('File action failed:', err);
    }
  }, [fileActionState, handleOpenFileFromTree, handleRefreshFolder, onCreateTab, setTabs]);

  const closeFileActionModal = useCallback(() => {
    setFileActionState(prev => ({ ...prev, isOpen: false }));
  }, []);

  return {
    folderPath,
    setFolderPath,
    fileTree,
    setFileTree,
    fileActionState,
    closeFileActionModal,
    handleRefreshFolder,
    handleLoadFolderChildren,
    handleOpenFolder,
    handleSwitchFolder,
    handleMoveItem,
    handleOpenFileFromTree,
    handleCreateFileInFolder,
    handleOpenNewDocModal,
    handleCreateFolderInDir,
    handleDeleteItem,
    handleRenameItem,
    handleFileActionConfirm,
  };
}
