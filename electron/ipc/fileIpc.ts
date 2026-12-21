/**
 * @file electron/ipc/fileIpc.ts
 * @description 注册文件系统与目录树 IPC 处理器（打开文件/文件夹、读写、新建、重命名、删除及资源管理器定位）
 * @module Electron IPC 通信层
 */
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { decodeTextBuffer, TextFileEncoding } from './textEncoding';

export interface FileItem {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileItem[];
}

export interface WorkspaceSearchMatch {
  filePath: string;
  fileName: string;
  relPath: string;
  line: number;
  text: string;
}

const IMAGE_ASSET_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.bmp', '.ico'];
const SEARCHABLE_EXTS = new Set(['.md', '.markdown', '.txt', '.log', '.json']);
const TREE_ALLOWED_EXTS = new Set(['.md', '.markdown', '.txt', '.log', '.json', '.docx', '.png', '.jpg', '.jpeg', '.svg', '.gif']);
const IGNORED_DIRS = new Set(['node_modules', '.git', '.vscode', 'dist', 'dist-electron', 'release']);

/**
 * 递归扫描工作区目录树中的 Markdown、纯文本与常见图片文件（跳过构建与依赖目录）
 */
export function scanDirectory(dir: string, depth = 0, maxDepth = 3): FileItem[] {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const items: FileItem[] = [];
    const ignored = new Set(['node_modules', '.git', '.vscode', 'dist', 'dist-electron', 'release']);

    for (const entry of entries) {
      if (ignored.has(entry.name)) continue;

      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const item: FileItem = {
          name: entry.name,
          path: fullPath,
          isDirectory: true,
        };
        if (depth < maxDepth) {
          item.children = scanDirectory(fullPath, depth + 1, maxDepth);
        }
        items.push(item);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (TREE_ALLOWED_EXTS.has(ext)) {
          items.push({
            name: entry.name,
            path: fullPath,
            isDirectory: false,
          });
        }
      }
    }

    return items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });
  } catch (err) {
    console.error('Failed to read dir:', dir, err);
    return [];
  }
}

/**
 * 异步递归扫描工作区目录树中的 Markdown、纯文本与常见图片文件（避免同步 I/O 阻塞主进程事件循环）
 */
export async function scanDirectoryAsync(dir: string, depth = 0, maxDepth = 3): Promise<FileItem[]> {
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const items: FileItem[] = [];
    const subTasks: Promise<void>[] = [];

    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;

      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const item: FileItem = {
          name: entry.name,
          path: fullPath,
          isDirectory: true,
        };
        if (depth < maxDepth) {
          subTasks.push(
            scanDirectoryAsync(fullPath, depth + 1, maxDepth).then(children => {
              item.children = children;
            })
          );
        }
        items.push(item);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (TREE_ALLOWED_EXTS.has(ext)) {
          items.push({
            name: entry.name,
            path: fullPath,
            isDirectory: false,
          });
        }
      }
    }

    if (subTasks.length > 0) {
      await Promise.all(subTasks);
    }

    return items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });
  } catch (err) {
    console.error('Failed to read dir:', dir, err);
    return [];
  }
}

/**
 * 注册文件系统打开、保存、目录扫描、本地图片落盘与工作区全文检索 IPC 处理器
 */
export function registerFileIpc(
  getMainWindow: () => BrowserWindow | null,
  onAssetContextChange?: (docPath?: string | null, workspacePath?: string | null) => void
) {
  ipcMain.handle('file:open', async () => {
    const win = getMainWindow();
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      title: '打开文档、纯文本或 Word 文件',
      properties: ['openFile'],
      filters: [
        { name: '支持的所有文档 (.md / .txt / .json / .docx)', extensions: ['md', 'markdown', 'txt', 'log', 'json', 'docx'] },
        { name: 'Markdown 文档', extensions: ['md', 'markdown'] },
        { name: 'Word 文档 (只读预览)', extensions: ['docx'] },
        { name: '纯文本文件', extensions: ['txt', 'log'] },
        { name: 'JSON 文件', extensions: ['json'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0];
    const name = path.basename(filePath);
    if (/\.docx?$/i.test(filePath)) {
      return { path: filePath, name, content: '', encoding: 'utf-8' as TextFileEncoding, isBinary: true };
    }
    if (/\.(txt|log|json)$/i.test(filePath)) {
      const buf = await fs.promises.readFile(filePath);
      const decoded = decodeTextBuffer(buf);
      return { path: filePath, name, content: decoded.content, encoding: decoded.encoding };
    }
    const content = await fs.promises.readFile(filePath, 'utf-8');
    return { path: filePath, name, content, encoding: 'utf-8' as TextFileEncoding };
  });

  ipcMain.handle('folder:open', async () => {
    const win = getMainWindow();
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      title: '打开知识库文件夹',
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;

    const folderPath = result.filePaths[0];
    return { folderPath, tree: await scanDirectoryAsync(folderPath) };
  });

  ipcMain.handle('folder:read', async (_event, dirPath: string) => scanDirectoryAsync(dirPath));
  ipcMain.handle('file:read', async (_event, filePath: string) => fs.promises.readFile(filePath, 'utf-8'));

  ipcMain.handle(
    'file:readWithEncoding',
    async (_event, filePath: string, preferredEncoding?: TextFileEncoding) => {
      const buf = await fs.promises.readFile(filePath);
      return decodeTextBuffer(buf, preferredEncoding);
    }
  );

  ipcMain.handle('file:readBinary', async (_event, filePath: string) => {
    const stat = await fs.promises.stat(filePath);
    const buf = await fs.promises.readFile(filePath);
    return {
      data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
      size: stat.size,
    };
  });

  ipcMain.handle('file:write', async (_event, filePath: string, content: string) => {
    await fs.promises.writeFile(filePath, content, 'utf-8');
    return true;
  });

  ipcMain.handle('file:saveAs', async (_event, defaultName: string, content: string) => {
    const win = getMainWindow();
    if (!win) return null;
    const isJsonDefault = /\.json$/i.test(defaultName || '');
    const isTxtDefault = /\.(txt|log)$/i.test(defaultName || '');
    const filters = isJsonDefault
      ? [
          { name: 'JSON 文件', extensions: ['json'] },
          { name: '纯文本文件', extensions: ['txt', 'log'] },
          { name: 'Markdown 文件', extensions: ['md', 'markdown'] },
        ]
      : isTxtDefault
        ? [
            { name: '纯文本文件', extensions: ['txt', 'log'] },
            { name: 'JSON 文件', extensions: ['json'] },
            { name: 'Markdown 文件', extensions: ['md', 'markdown'] },
          ]
        : [
            { name: 'Markdown 文件', extensions: ['md', 'markdown'] },
            { name: '纯文本文件', extensions: ['txt', 'log'] },
            { name: 'JSON 文件', extensions: ['json'] },
          ];
    const result = await dialog.showSaveDialog(win, {
      title: isJsonDefault ? '另存为 JSON 文件' : isTxtDefault ? '另存为纯文本文件' : '另存为 Markdown 文件',
      defaultPath: defaultName || 'Untitled.md',
      filters,
    });
    if (result.canceled || !result.filePath) return null;

    await fs.promises.writeFile(result.filePath, content, 'utf-8');
    return { path: result.filePath, name: path.basename(result.filePath) };
  });

  ipcMain.handle('file:create', async (_event, dirPath: string, fileName: string) => {
    const hasKnownExt = /\.(md|markdown|txt|log|json)$/i.test(fileName);
    const targetName = hasKnownExt ? fileName : `${fileName}.md`;
    const targetPath = path.join(dirPath, targetName);
    const initialContent = /\.json$/i.test(targetName)
      ? '{\n  \n}\n'
      : /\.(txt|log)$/i.test(targetName)
        ? ''
        : `# ${targetName.replace(/\.(md|markdown)$/i, '')}\n\n`;
    await fs.promises.writeFile(targetPath, initialContent, 'utf-8');
    return { path: targetPath, name: targetName };
  });

  ipcMain.handle('folder:create', async (_event, dirPath: string, folderName: string) => {
    const targetPath = path.join(dirPath, folderName);
    await fs.promises.mkdir(targetPath, { recursive: true });
    return targetPath;
  });

  ipcMain.handle('item:delete', async (_event, itemPath: string) => {
    try {
      await shell.trashItem(itemPath);
      return true;
    } catch {
      await fs.promises.rm(itemPath, { recursive: true, force: true });
      return true;
    }
  });

  ipcMain.handle('item:rename', async (_event, oldPath: string, newName: string) => {
    const newPath = path.join(path.dirname(oldPath), newName);
    await fs.promises.rename(oldPath, newPath);
    return newPath;
  });

  ipcMain.handle('system:showItem', (_event, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  ipcMain.handle('system:openExternal', async (_event, url: string) => {
    try {
      if (url && (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:'))) {
        await shell.openExternal(url);
        return true;
      }
    } catch (err) {
      console.error('Failed to open external URL:', err);
    }
    return false;
  });

  ipcMain.handle(
    'workspace:setContext',
    (_event, payload: { docPath?: string | null; workspacePath?: string | null }) => {
      onAssetContextChange?.(payload?.docPath, payload?.workspacePath);
    }
  );

  const persistImageBuffer = async (
    buffer: Buffer,
    origName: string,
    docPath?: string | null,
    workspacePath?: string | null
  ) => {
    const ext = path.extname(origName).toLowerCase() || '.png';
    const safeExt = IMAGE_ASSET_EXTS.includes(ext) ? ext : '.png';
    const baseName = path
      .basename(origName, path.extname(origName))
      .replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'image';
    const stamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
    const rand = Math.random().toString(36).slice(2, 6);
    const fileName = `${baseName}-${stamp}-${rand}${safeExt}`;

    const baseDir = docPath
      ? path.dirname(docPath)
      : workspacePath || null;

    if (baseDir) {
      const assetsDir = path.join(baseDir, 'assets');
      await fs.promises.mkdir(assetsDir, { recursive: true });
      const absPath = path.join(assetsDir, fileName);
      await fs.promises.writeFile(absPath, buffer);
      return {
        markdownPath: `./assets/${fileName}`,
        absPath,
        fileName,
      };
    }

    const draftAssetsDir = path.join(app.getPath('userData'), 'draft-assets');
    await fs.promises.mkdir(draftAssetsDir, { recursive: true });
    const absPath = path.join(draftAssetsDir, fileName);
    await fs.promises.writeFile(absPath, buffer);
    return {
      markdownPath: `mf-asset://local/?path=${encodeURIComponent(absPath)}`,
      absPath,
      fileName,
    };
  };

  ipcMain.handle(
    'asset:save',
    async (
      _event,
      payload: { docPath?: string | null; workspacePath?: string | null; fileName: string; base64Data: string }
    ) => {
      const rawBase64 = (payload.base64Data || '').replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(rawBase64, 'base64');
      return persistImageBuffer(buf, payload.fileName || 'pasted-image.png', payload.docPath, payload.workspacePath);
    }
  );

  ipcMain.handle(
    'asset:pickImage',
    async (_event, payload: { docPath?: string | null; workspacePath?: string | null }) => {
      const win = getMainWindow();
      if (!win) return null;
      const result = await dialog.showOpenDialog(win, {
        title: '选择要插入的图片',
        properties: ['openFile'],
        filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp'] }],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      const srcPath = result.filePaths[0];
      const buf = await fs.promises.readFile(srcPath);
      return persistImageBuffer(buf, path.basename(srcPath), payload?.docPath, payload?.workspacePath);
    }
  );

  ipcMain.handle(
    'workspace:search',
    async (
      _event,
      dirPath: string,
      query: string,
      options?: { caseSensitive?: boolean; maxResults?: number }
    ) => {
      const trimmed = (query || '').trim();
      if (!dirPath || !trimmed || !fs.existsSync(dirPath)) {
        return { matches: [] as WorkspaceSearchMatch[], truncated: false, scannedFiles: 0 };
      }

      const caseSensitive = Boolean(options?.caseSensitive);
      const maxResults = options?.maxResults || 400;
      const needle = caseSensitive ? trimmed : trimmed.toLowerCase();
      const matches: WorkspaceSearchMatch[] = [];
      let truncated = false;
      let scannedFiles = 0;

      const walk = async (dir: string) => {
        if (truncated) return;
        let entries: fs.Dirent[];
        try {
          entries = await fs.promises.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }

        for (const entry of entries) {
          if (truncated) break;
          if (IGNORED_DIRS.has(entry.name)) continue;
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await walk(fullPath);
          } else {
            const ext = path.extname(entry.name).toLowerCase();
            if (!SEARCHABLE_EXTS.has(ext)) continue;
            scannedFiles++;
            try {
              const content = await fs.promises.readFile(fullPath, 'utf-8');
              const hayDoc = caseSensitive ? content : content.toLowerCase();
              if (!hayDoc.includes(needle)) continue;

              const lines = content.split(/\r?\n/);
              const relPath = path.relative(dirPath, fullPath).replace(/\\/g, '/');
              for (let i = 0; i < lines.length; i++) {
                const lineStr = lines[i];
                const hayLine = caseSensitive ? lineStr : lineStr.toLowerCase();
                if (hayLine.includes(needle)) {
                  matches.push({
                    filePath: fullPath,
                    fileName: entry.name,
                    relPath,
                    line: i + 1,
                    text: lineStr.trim().slice(0, 180),
                  });
                  if (matches.length >= maxResults) {
                    truncated = true;
                    break;
                  }
                }
              }
            } catch {}
          }
        }
      };

      await walk(dirPath);
      return { matches, truncated, scannedFiles };
    }
  );
}
