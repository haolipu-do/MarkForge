/**
 * @file electron/ipc/syncIpc.ts
 * @description 注册双链关系扫描（WikiLink）、图形化 Git 版本控制与 WebDAV 增量云同步 IPC 处理器
 * @module Electron IPC 通信层
 */
import { ipcMain } from 'electron';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';

const execFileAsync = promisify(execFile);

const IGNORED_DIRS = new Set(['node_modules', '.git', '.vscode', 'dist', 'dist-electron', 'release']);
const NOTE_EXTS = new Set(['.md', '.markdown']);
const SYNC_EXTS = new Set(['.md', '.markdown', '.txt', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']);
const WIKI_LINK_RE = /\[\[([^[\]|#\n]+?)(?:#[^[\]|\n]*)?(?:\|([^[\]\n]+?))?\]\]/g;

export interface ScannedWikiNode {
  path: string;
  name: string;
  relPath: string;
  title: string;
}

export interface ScannedWikiEdge {
  sourcePath: string;
  sourceName: string;
  sourceRelPath: string;
  targetName: string;
  resolvedPath: string | null;
  line: number;
  snippet: string;
}

export interface GitFileStatus {
  code: string;
  path: string;
}

async function runGit(cwd: string, args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      windowsHide: true,
      timeout: 30_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout || '', stderr: stderr || '' };
  } catch (err: any) {
    return {
      ok: false,
      stdout: err?.stdout || '',
      stderr: err?.stderr || err?.message || String(err),
    };
  }
}

function buildBasicAuth(username: string, password: string): string {
  return 'Basic ' + Buffer.from(`${username}:${password}`, 'utf-8').toString('base64');
}

function joinRemoteUrl(baseUrl: string, ...parts: string[]): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const encoded = parts
    .flatMap(p => p.split('/').filter(Boolean))
    .map(seg => encodeURIComponent(seg))
    .join('/');
  return encoded ? `${cleanBase}/${encoded}` : cleanBase;
}

async function ensureRemoteDir(baseUrl: string, authHeader: string, remoteSubDir: string): Promise<void> {
  const segments = remoteSubDir.split('/').filter(Boolean);
  let acc = baseUrl.trim().replace(/\/+$/, '');
  for (const seg of segments) {
    acc = `${acc}/${encodeURIComponent(seg)}`;
    try {
      await fetch(acc, {
        method: 'MKCOL',
        headers: { Authorization: authHeader },
      });
    } catch {}
  }
}

/**
 * 注册双链全库扫描、Git 版本控制与 WebDAV 私人云增量同步 IPC 处理器
 */
export function registerSyncIpc() {
  // 1. 扫描工作区双链与反向链接图谱
  ipcMain.handle('workspace:scanLinks', async (_event, dirPath: string) => {
    if (!dirPath || !fs.existsSync(dirPath)) {
      return { nodes: [] as ScannedWikiNode[], edges: [] as ScannedWikiEdge[] };
    }

    const nodes: ScannedWikiNode[] = [];
    const fileContents = new Map<string, string>();

    const walk = async (dir: string) => {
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
          await walk(fullPath);
        } else if (NOTE_EXTS.has(path.extname(entry.name).toLowerCase())) {
          try {
            const content = await fs.promises.readFile(fullPath, 'utf-8');
            const relPath = path.relative(dirPath, fullPath).replace(/\\/g, '/');
            const headingMatch = content.match(/^#\s+(.+)$/m);
            const title = headingMatch ? headingMatch[1].trim() : entry.name.replace(/\.(md|markdown)$/i, '');
            nodes.push({ path: fullPath, name: entry.name, relPath, title });
            fileContents.set(fullPath, content);
          } catch {}
        }
      }
    };

    await walk(dirPath);

    const resolveTarget = (target: string): string | null => {
      const clean = target.trim().replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
      const cleanNoExt = clean.replace(/\.(md|markdown)$/i, '');
      for (const n of nodes) {
        const rel = n.relPath.toLowerCase();
        const relNoExt = rel.replace(/\.(md|markdown)$/i, '');
        if (rel === clean || relNoExt === cleanNoExt) return n.path;
      }
      for (const n of nodes) {
        const base = n.name.toLowerCase();
        const baseNoExt = base.replace(/\.(md|markdown)$/i, '');
        if (base === clean || baseNoExt === cleanNoExt) return n.path;
      }
      return null;
    };

    const edges: ScannedWikiEdge[] = [];
    for (const node of nodes) {
      const content = fileContents.get(node.path) || '';
      const lines = content.split(/\r?\n/);
      let inCode = false;
      for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trim();
        if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
          inCode = !inCode;
          continue;
        }
        if (inCode) continue;
        const cleanLine = lines[i].replace(/`[^`]*`/g, ' ');
        WIKI_LINK_RE.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = WIKI_LINK_RE.exec(cleanLine)) !== null) {
          const targetName = m[1].trim();
          if (!targetName) continue;
          edges.push({
            sourcePath: node.path,
            sourceName: node.name,
            sourceRelPath: node.relPath,
            targetName,
            resolvedPath: resolveTarget(targetName),
            line: i + 1,
            snippet: lines[i].trim().slice(0, 140),
          });
        }
      }
    }

    return { nodes, edges };
  });

  // 2. Git 版本控制集成
  ipcMain.handle('git:status', async (_event, dirPath: string) => {
    if (!dirPath || !fs.existsSync(dirPath)) {
      return { isRepo: false, gitAvailable: false, branch: '', hasRemote: false, files: [] as GitFileStatus[], error: '工作区目录不存在' };
    }
    const ver = await runGit(dirPath, ['--version']);
    if (!ver.ok) {
      return { isRepo: false, gitAvailable: false, branch: '', hasRemote: false, files: [] as GitFileStatus[], error: '本机未检测到 git 命令行工具' };
    }
    const inside = await runGit(dirPath, ['rev-parse', '--is-inside-work-tree']);
    if (!inside.ok || inside.stdout.trim() !== 'true') {
      return { isRepo: false, gitAvailable: true, branch: '', hasRemote: false, files: [] as GitFileStatus[] };
    }
    const branchRes = await runGit(dirPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const remoteRes = await runGit(dirPath, ['remote']);
    const statusRes = await runGit(dirPath, ['status', '--porcelain=v1']);
    const files: GitFileStatus[] = statusRes.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map(line => ({
        code: line.slice(0, 2).trim() || 'M',
        path: line.slice(3).trim(),
      }));

    return {
      isRepo: true,
      gitAvailable: true,
      branch: branchRes.ok ? branchRes.stdout.trim() : 'main',
      hasRemote: Boolean(remoteRes.ok && remoteRes.stdout.trim()),
      files,
    };
  });

  ipcMain.handle('git:init', async (_event, dirPath: string) => runGit(dirPath, ['init']));

  ipcMain.handle('git:diff', async (_event, dirPath: string, filePath: string) => {
    const res = await runGit(dirPath, ['diff', '--', filePath]);
    if (res.ok && res.stdout.trim()) return res;
    return runGit(dirPath, ['diff', '--cached', '--', filePath]);
  });

  ipcMain.handle('git:commit', async (_event, dirPath: string, message: string) => {
    const addRes = await runGit(dirPath, ['add', '-A']);
    if (!addRes.ok) return addRes;
    return runGit(dirPath, ['commit', '-m', message.trim() || 'docs: update notes']);
  });

  ipcMain.handle('git:pull', async (_event, dirPath: string) => runGit(dirPath, ['pull']));
  ipcMain.handle('git:push', async (_event, dirPath: string) => runGit(dirPath, ['push']));

  // 3. WebDAV 私人云同步
  ipcMain.handle(
    'webdav:test',
    async (_event, cfg: { url: string; username: string; password: string; remoteDir: string }) => {
      try {
        const auth = buildBasicAuth(cfg.username, cfg.password);
        const target = joinRemoteUrl(cfg.url, cfg.remoteDir || '');
        const res = await fetch(target, {
          method: 'PROPFIND',
          headers: { Authorization: auth, Depth: '0' },
        });
        if (res.ok || res.status === 207) {
          return { ok: true, message: 'WebDAV 连接校验成功！' };
        }
        if (res.status === 404) {
          await ensureRemoteDir(cfg.url, auth, cfg.remoteDir || '');
          return { ok: true, message: 'WebDAV 连接成功，已自动创建远端同步目录！' };
        }
        return { ok: false, message: `连接失败 (HTTP ${res.status})` };
      } catch (err: any) {
        return { ok: false, message: `请求异常: ${err?.message || String(err)}` };
      }
    }
  );

  ipcMain.handle(
    'webdav:pushWorkspace',
    async (_event, dirPath: string, cfg: { url: string; username: string; password: string; remoteDir: string }) => {
      if (!dirPath || !fs.existsSync(dirPath)) return { ok: false, uploaded: 0, message: '请先打开本地工作区文件夹' };
      try {
        const auth = buildBasicAuth(cfg.username, cfg.password);
        await ensureRemoteDir(cfg.url, auth, cfg.remoteDir || '');

        let uploaded = 0;
        const createdDirs = new Set<string>();

        const walkAndPush = async (dir: string) => {
          const entries = await fs.promises.readdir(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (IGNORED_DIRS.has(entry.name)) continue;
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              await walkAndPush(fullPath);
            } else if (SYNC_EXTS.has(path.extname(entry.name).toLowerCase())) {
              const rel = path.relative(dirPath, fullPath).replace(/\\/g, '/');
              const relDir = path.posix.dirname(rel);
              if (relDir && relDir !== '.' && !createdDirs.has(relDir)) {
                await ensureRemoteDir(cfg.url, auth, `${cfg.remoteDir || ''}/${relDir}`);
                createdDirs.add(relDir);
              }
              const content = await fs.promises.readFile(fullPath);
              const targetUrl = joinRemoteUrl(cfg.url, cfg.remoteDir || '', rel);
              const res = await fetch(targetUrl, {
                method: 'PUT',
                headers: { Authorization: auth, 'Content-Type': 'application/octet-stream' },
                body: content,
              });
              if (res.ok || res.status === 201 || res.status === 204) {
                uploaded++;
              }
            }
          }
        };

        await walkAndPush(dirPath);
        return { ok: true, uploaded, message: `已成功上传 ${uploaded} 个工作区文件至 WebDAV。` };
      } catch (err: any) {
        return { ok: false, uploaded: 0, message: `上传失败: ${err?.message || String(err)}` };
      }
    }
  );

  ipcMain.handle(
    'webdav:pullWorkspace',
    async (_event, dirPath: string, cfg: { url: string; username: string; password: string; remoteDir: string }) => {
      if (!dirPath || !fs.existsSync(dirPath)) return { ok: false, downloaded: 0, message: '请先打开本地工作区文件夹' };
      try {
        const auth = buildBasicAuth(cfg.username, cfg.password);
        const listUrl = joinRemoteUrl(cfg.url, cfg.remoteDir || '');
        const res = await fetch(listUrl, {
          method: 'PROPFIND',
          headers: { Authorization: auth, Depth: '1' },
        });
        if (!res.ok && res.status !== 207) {
          return { ok: false, downloaded: 0, message: `拉取目录失败 (HTTP ${res.status})` };
        }
        const xml = await res.text();
        const hrefMatches = Array.from(xml.matchAll(/<[^:>]*:?href[^>]*>([^<]+)<\/[^:>]*:?href>/gi)).map(m => m[1]);
        const basePath = new URL(listUrl).pathname.replace(/\/+$/, '');
        let downloaded = 0;

        for (const rawHref of hrefMatches) {
          let pathname = rawHref;
          try {
            if (rawHref.startsWith('http')) pathname = new URL(rawHref).pathname;
          } catch {}
          const decodedPath = decodeURIComponent(pathname).replace(/\/+$/, '');
          if (!decodedPath || decodedPath === decodeURIComponent(basePath)) continue;
          const fileName = path.posix.basename(decodedPath);
          if (!SYNC_EXTS.has(path.extname(fileName).toLowerCase())) continue;

          const fileUrl = rawHref.startsWith('http')
            ? rawHref
            : `${new URL(cfg.url).origin}${pathname}`;
          const fileRes = await fetch(fileUrl, { headers: { Authorization: auth } });
          if (fileRes.ok) {
            const arrBuf = await fileRes.arrayBuffer();
            await fs.promises.writeFile(path.join(dirPath, fileName), Buffer.from(arrBuf));
            downloaded++;
          }
        }
        return { ok: true, downloaded, message: `已从 WebDAV 远端目录拉取 ${downloaded} 个文件到本地。` };
      } catch (err: any) {
        return { ok: false, downloaded: 0, message: `拉取失败: ${err?.message || String(err)}` };
      }
    }
  );
}
