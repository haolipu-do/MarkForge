/**
 * @file electron/ipc/fileIpc.ts
 * @description 注册文件系统与目录树 IPC 处理器（打开文件/文件夹、读写、新建、重命名、删除及资源管理器定位）
 * @module Electron IPC 通信层
 */
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { decodeTextBuffer, TextFileEncoding } from './textEncoding';

export interface FileItem {
  name: string;
  path: string;
  isDirectory: boolean;
  mtimeMs?: number;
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
          let mtimeMs: number | undefined;
          try {
            const st = fs.statSync(fullPath);
            mtimeMs = st.mtimeMs;
          } catch {}
          items.push({
            name: entry.name,
            path: fullPath,
            isDirectory: false,
            mtimeMs,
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
          let mtimeMs: number | undefined;
          try {
            const st = await fs.promises.stat(fullPath);
            mtimeMs = st.mtimeMs;
          } catch {}
          items.push({
            name: entry.name,
            path: fullPath,
            isDirectory: false,
            mtimeMs,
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

  // 外部文件变更监听（记录本应用自身写入时间戳以防自动保存误报）
  const selfWriteTimestamps = new Map<string, number>();
  const watchers = new Map<string, fs.FSWatcher>();
  const watchDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const normWatchKey = (p: string) => path.resolve(p).toLowerCase();
  const markSelfWrite = (p: string) => {
    selfWriteTimestamps.set(normWatchKey(p), Date.now());
  };

  const closeWatcherForKey = (key: string) => {
    const existing = watchers.get(key);
    if (existing) {
      try {
        existing.close();
      } catch {}
      watchers.delete(key);
    }
    const timer = watchDebounceTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      watchDebounceTimers.delete(key);
    }
  };

  const startWatchFile = (filePath: string) => {
    const resolved = path.resolve(filePath);
    const key = normWatchKey(resolved);
    if (watchers.has(key)) return;
    if (!fs.existsSync(resolved)) return;
    try {
      const watcher = fs.watch(resolved, { persistent: false }, () => {
        const lastSelf = selfWriteTimestamps.get(key) || 0;
        if (Date.now() - lastSelf < 1500) return;

        const prevTimer = watchDebounceTimers.get(key);
        if (prevTimer) clearTimeout(prevTimer);
        watchDebounceTimers.set(
          key,
          setTimeout(() => {
            watchDebounceTimers.delete(key);
            const win = getMainWindow();
            if (!win || win.isDestroyed()) return;
            const lastSelfAfter = selfWriteTimestamps.get(key) || 0;
            if (Date.now() - lastSelfAfter < 1500) return;
            const exists = fs.existsSync(resolved);
            win.webContents.send('file:externalChanged', {
              path: resolved,
              event: exists ? 'change' : 'removed',
            });
            if (!exists) {
              closeWatcherForKey(key);
            }
          }, 350)
        );
      });
      watcher.on('error', () => {
        closeWatcherForKey(key);
      });
      watchers.set(key, watcher);
    } catch {
      // 忽略网络盘或权限受限文件的监听异常
    }
  };

  ipcMain.handle('file:syncWatched', (_event, filePaths: string[]) => {
    const desired = new Set<string>();
    const list = Array.isArray(filePaths) ? filePaths : [];
    for (const fp of list) {
      if (typeof fp !== 'string' || !fp.trim()) continue;
      const key = normWatchKey(fp);
      desired.add(key);
      startWatchFile(fp);
    }
    for (const key of Array.from(watchers.keys())) {
      if (!desired.has(key)) {
        closeWatcherForKey(key);
      }
    }
    return watchers.size;
  });

  app.once('before-quit', () => {
    for (const key of Array.from(watchers.keys())) {
      closeWatcherForKey(key);
    }
  });

  ipcMain.handle('file:write', async (_event, filePath: string, content: string) => {
    markSelfWrite(filePath);
    await fs.promises.writeFile(filePath, content, 'utf-8');
    markSelfWrite(filePath);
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
    markSelfWrite(result.filePath);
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

  // 拖拽移动文件/文件夹至目标目录（防自我嵌套与静默覆盖）
  ipcMain.handle('item:move', async (_event, srcPath: string, destDir: string) => {
    const resolvedSrc = path.resolve(srcPath);
    const resolvedDestDir = path.resolve(destDir);
    const destStat = await fs.promises.stat(resolvedDestDir);
    if (!destStat.isDirectory()) {
      return { ok: false, error: '目标路径不是文件夹' };
    }
    const baseName = path.basename(resolvedSrc);
    const targetPath = path.join(resolvedDestDir, baseName);
    const normSrc = resolvedSrc.toLowerCase();
    const normTarget = targetPath.toLowerCase();
    if (normSrc === normTarget || path.dirname(resolvedSrc).toLowerCase() === resolvedDestDir.toLowerCase()) {
      return { ok: false, error: '已在当前目录中' };
    }
    if (
      resolvedDestDir.toLowerCase() === normSrc ||
      resolvedDestDir.toLowerCase().startsWith(normSrc + path.sep.toLowerCase())
    ) {
      return { ok: false, error: '不能将文件夹移动到自身或其子目录内' };
    }
    if (fs.existsSync(targetPath)) {
      return { ok: false, error: `目标目录已存在同名项「${baseName}」` };
    }
    // 关闭源路径及其子项的 fs.watch，防止自身移动触发“文件被外部删除”误报
    const srcPrefix = normSrc + path.sep.toLowerCase();
    for (const key of Array.from(watchers.keys())) {
      if (key === normSrc || key.startsWith(srcPrefix)) {
        closeWatcherForKey(key);
      }
    }
    await fs.promises.rename(resolvedSrc, targetPath);
    markSelfWrite(targetPath);
    return { ok: true, newPath: targetPath };
  });

  // 读取工作区 .markforge/templates/ 下的自定义 Markdown 模板
  ipcMain.handle('workspace:listTemplates', async (_event, dirPath: string) => {
    if (!dirPath) return [];
    const tplDir = path.join(dirPath, '.markforge', 'templates');
    if (!fs.existsSync(tplDir)) return [];
    try {
      const entries = await fs.promises.readdir(tplDir, { withFileTypes: true });
      const results: Array<{ name: string; fileName: string; content: string; path: string }> = [];
      for (const entry of entries) {
        if (!entry.isFile() || !/\.(md|markdown)$/i.test(entry.name)) continue;
        const full = path.join(tplDir, entry.name);
        try {
          const content = await fs.promises.readFile(full, 'utf-8');
          results.push({
            name: entry.name.replace(/\.(md|markdown)$/i, ''),
            fileName: entry.name,
            content,
            path: full,
          });
        } catch {}
      }
      return results;
    } catch {
      return [];
    }
  });

  // 创建或打开每日日记（不会覆盖已存在的日记内容）
  ipcMain.handle(
    'workspace:ensureDailyNote',
    async (_event, baseDir: string, relDir: string, fileName: string, initialContent: string) => {
      const targetDir = relDir ? path.join(baseDir, relDir) : baseDir;
      await fs.promises.mkdir(targetDir, { recursive: true });
      const targetPath = path.join(targetDir, fileName);
      let created = false;
      try {
        await fs.promises.writeFile(targetPath, initialContent, { encoding: 'utf-8', flag: 'wx' });
        markSelfWrite(targetPath);
        created = true;
      } catch (err: any) {
        if (err?.code !== 'EEXIST') throw err;
      }
      return { path: targetPath, name: fileName, created };
    }
  );

  // 本地无感历史快照（存放于 userData/snapshots/<sha1>/，每文件最多保留 20 份）
  const snapshotsRoot = path.join(app.getPath('userData'), 'snapshots');
  const MAX_SNAPSHOTS_PER_FILE = 20;

  const getFileSnapshotDir = (filePath: string) => {
    const hash = crypto.createHash('sha1').update(path.resolve(filePath).toLowerCase()).digest('hex');
    return path.join(snapshotsRoot, hash);
  };

  ipcMain.handle('snapshot:save', async (_event, filePath: string, content: string) => {
    if (!filePath || typeof content !== 'string' || content.length > 2_000_000) return null;
    try {
      const dir = getFileSnapshotDir(filePath);
      await fs.promises.mkdir(dir, { recursive: true });
      const metaPath = path.join(dir, 'index.json');
      let entries: Array<{ id: string; createdAt: number; chars: number; hash: string }> = [];
      try {
        entries = JSON.parse(await fs.promises.readFile(metaPath, 'utf-8'));
        if (!Array.isArray(entries)) entries = [];
      } catch {}

      const contentHash = crypto.createHash('sha1').update(content).digest('hex');
      if (entries.length > 0 && entries[0].hash === contentHash) {
        return { skipped: true, count: entries.length };
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await fs.promises.writeFile(path.join(dir, `${id}.md`), content, 'utf-8');
      entries.unshift({ id, createdAt: Date.now(), chars: content.length, hash: contentHash });

      const removed = entries.slice(MAX_SNAPSHOTS_PER_FILE);
      entries = entries.slice(0, MAX_SNAPSHOTS_PER_FILE);
      await fs.promises.writeFile(metaPath, JSON.stringify(entries), 'utf-8');

      for (const old of removed) {
        fs.promises.unlink(path.join(dir, `${old.id}.md`)).catch(() => {});
      }
      return { skipped: false, id, count: entries.length };
    } catch {
      return null;
    }
  });

  ipcMain.handle('snapshot:list', async (_event, filePath: string) => {
    if (!filePath) return [];
    try {
      const metaPath = path.join(getFileSnapshotDir(filePath), 'index.json');
      const raw = await fs.promises.readFile(metaPath, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  ipcMain.handle('snapshot:read', async (_event, filePath: string, snapshotId: string) => {
    if (!filePath || !snapshotId || !/^[a-z0-9-]+$/i.test(snapshotId)) return null;
    try {
      return await fs.promises.readFile(path.join(getFileSnapshotDir(filePath), `${snapshotId}.md`), 'utf-8');
    } catch {
      return null;
    }
  });

  // 扫描工作区 Markdown 标签（YAML tags + 正文 #标签）
  ipcMain.handle('workspace:scanTags', async (_event, dirPath: string) => {
    if (!dirPath || !fs.existsSync(dirPath)) return [];
    const tagMap = new Map<string, Array<{ path: string; name: string; relPath: string }>>();

    const extractFromText = (md: string): string[] => {
      const found = new Set<string>();
      let body = md;
      if (md.startsWith('---')) {
        const lines = md.split(/\r?\n/);
        if (lines[0]?.trim() === '---') {
          let endIdx = -1;
          for (let i = 1; i < lines.length; i++) {
            if (lines[i].trim() === '---') {
              endIdx = i;
              break;
            }
          }
          if (endIdx > 0) {
            let inList = false;
            for (let i = 1; i < endIdx; i++) {
              const t = lines[i].trim();
              if (inList) {
                const m = t.match(/^-\s+(.+)$/);
                if (m) {
                  const tag = m[1].trim().replace(/^['"#]+|['"]+$/g, '');
                  if (tag) found.add(tag);
                  continue;
                }
                inList = false;
              }
              const kv = lines[i].match(/^(?:tags|tag)\s*:\s*(.*)$/i);
              if (kv) {
                const val = kv[1].trim();
                if (!val) inList = true;
                else if (val.startsWith('[') && val.endsWith(']')) {
                  val.slice(1, -1).split(',').map(s => s.trim().replace(/^['"#]+|['"]+$/g, '')).filter(Boolean).forEach(s => found.add(s));
                } else {
                  val.split(/[\s,]+/).map(s => s.trim().replace(/^['"#]+|['"]+$/g, '')).filter(Boolean).forEach(s => found.add(s));
                }
              }
            }
            body = lines.slice(endIdx + 1).join('\n');
          }
        }
      }
      let inCode = false;
      for (const line of body.split(/\r?\n/)) {
        const tr = line.trim();
        if (tr.startsWith('```') || tr.startsWith('~~~')) {
          inCode = !inCode;
          continue;
        }
        if (inCode) continue;
        const stripped = line.replace(/`[^`]*`/g, ' ');
        const re = /(?:^|[\s(（，。；、])#([A-Za-z\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5/-]{0,30})/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(stripped)) !== null) {
          if (m[1]) found.add(m[1]);
        }
      }
      return Array.from(found);
    };

    const walk = async (dir: string, depth = 0) => {
      if (depth > 10) return;
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full, depth + 1);
        } else if (/\.(md|markdown)$/i.test(entry.name)) {
          try {
            const st = await fs.promises.stat(full);
            if (st.size > 5 * 1024 * 1024) continue;
            const content = await fs.promises.readFile(full, 'utf-8');
            const tags = extractFromText(content);
            if (tags.length === 0) continue;
            const relPath = path.relative(dirPath, full).replace(/\\/g, '/');
            for (const tag of tags) {
              let list = tagMap.get(tag);
              if (!list) {
                list = [];
                tagMap.set(tag, list);
              }
              list.push({ path: full, name: entry.name, relPath });
            }
          } catch {}
        }
      }
    };

    await walk(dirPath);
    return Array.from(tagMap.entries())
      .map(([tag, files]) => ({ tag, count: files.length, files }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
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

  const buildWorkspaceMatcher = (
    query: string,
    opts?: { caseSensitive?: boolean; useRegex?: boolean; wholeWord?: boolean }
  ): { regex: RegExp | null; error: string | null } => {
    if (!query) return { regex: null, error: null };
    const core = opts?.useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = opts?.wholeWord ? `\\b(?:${core})\\b` : core;
    try {
      return { regex: new RegExp(pattern, opts?.caseSensitive ? 'g' : 'gi'), error: null };
    } catch (err: any) {
      return { regex: null, error: err?.message || '正则表达式语法错误' };
    }
  };

  const getAllowedExts = (extFilter?: 'all' | 'md' | 'txt') => {
    if (extFilter === 'md') return new Set(['.md', '.markdown']);
    if (extFilter === 'txt') return new Set(['.txt', '.log', '.json']);
    return SEARCHABLE_EXTS;
  };

  ipcMain.handle(
    'workspace:search',
    async (
      _event,
      dirPath: string,
      query: string,
      options?: {
        caseSensitive?: boolean;
        useRegex?: boolean;
        wholeWord?: boolean;
        extFilter?: 'all' | 'md' | 'txt';
        maxResults?: number;
      }
    ) => {
      const trimmed = (query || '').trim();
      if (!dirPath || !trimmed || !fs.existsSync(dirPath)) {
        return { matches: [] as WorkspaceSearchMatch[], truncated: false, scannedFiles: 0, error: undefined };
      }

      const { regex, error } = buildWorkspaceMatcher(trimmed, options);
      if (error || !regex) {
        return { matches: [] as WorkspaceSearchMatch[], truncated: false, scannedFiles: 0, error: error || undefined };
      }

      const allowedExts = getAllowedExts(options?.extFilter);
      const maxResults = options?.maxResults || 400;
      const matches: WorkspaceSearchMatch[] = [];
      let truncated = false;
      let scannedFiles = 0;

      const walk = async (dir: string, depth = 0) => {
        if (truncated || depth > 12) return;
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
            await walk(fullPath, depth + 1);
          } else {
            const ext = path.extname(entry.name).toLowerCase();
            if (!allowedExts.has(ext)) continue;
            scannedFiles++;
            try {
              const st = await fs.promises.stat(fullPath);
              if (st.size > 5 * 1024 * 1024) continue;
              const content = await fs.promises.readFile(fullPath, 'utf-8');
              regex.lastIndex = 0;
              if (!regex.test(content)) continue;

              const lines = content.split(/\r?\n/);
              const relPath = path.relative(dirPath, fullPath).replace(/\\/g, '/');
              for (let i = 0; i < lines.length; i++) {
                const lineStr = lines[i];
                regex.lastIndex = 0;
                if (regex.test(lineStr)) {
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
      return { matches, truncated, scannedFiles, error: undefined };
    }
  );

  // 工作区跨文件批量替换
  ipcMain.handle(
    'workspace:replace',
    async (
      _event,
      dirPath: string,
      query: string,
      replacement: string,
      options?: {
        caseSensitive?: boolean;
        useRegex?: boolean;
        wholeWord?: boolean;
        extFilter?: 'all' | 'md' | 'txt';
      }
    ) => {
      const trimmed = (query || '').trim();
      if (!dirPath || !trimmed || !fs.existsSync(dirPath)) {
        return { ok: false, filesChanged: 0, totalReplaced: 0, error: '无效的工作区或搜索关键词' };
      }
      const { regex, error } = buildWorkspaceMatcher(trimmed, options);
      if (error || !regex) {
        return { ok: false, filesChanged: 0, totalReplaced: 0, error: error || '正则表达式错误' };
      }
      const allowedExts = getAllowedExts(options?.extFilter);
      let filesChanged = 0;
      let totalReplaced = 0;
      const changedPaths: string[] = [];

      const walk = async (dir: string, depth = 0) => {
        if (depth > 12) return;
        let entries: fs.Dirent[];
        try {
          entries = await fs.promises.readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const entry of entries) {
          if (IGNORED_DIRS.has(entry.name)) continue;
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await walk(fullPath, depth + 1);
          } else {
            const ext = path.extname(entry.name).toLowerCase();
            if (!allowedExts.has(ext)) continue;
            try {
              const st = await fs.promises.stat(fullPath);
              if (st.size > 5 * 1024 * 1024) continue;
              const content = await fs.promises.readFile(fullPath, 'utf-8');
              const matches = content.match(regex);
              if (!matches || matches.length === 0) continue;
              const nextContent = options?.useRegex
                ? content.replace(regex, replacement)
                : content.replace(regex, () => replacement);
              if (nextContent !== content) {
                markSelfWrite(fullPath);
                await fs.promises.writeFile(fullPath, nextContent, 'utf-8');
                markSelfWrite(fullPath);
                filesChanged++;
                totalReplaced += matches.length;
                changedPaths.push(fullPath);
              }
            } catch {}
          }
        }
      };

      await walk(dirPath);
      return { ok: true, filesChanged, totalReplaced, changedPaths };
    }
  );
}
