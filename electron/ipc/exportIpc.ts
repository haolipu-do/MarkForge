/**
 * @file electron/ipc/exportIpc.ts
 * @description 注册文档多格式导出与剪贴板 IPC 处理器（PDF、离线主题化 HTML、整页长图 PNG、知识卡片批导出、纯文本及富文本复制）
 * @module Electron IPC 通信层
 */
import { BrowserWindow, clipboard, dialog, ipcMain, nativeImage } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

export interface ExportRenderOptions {
  htmlContent?: string;
  theme?: 'light' | 'dark';
  baseHref?: string;
  width?: number;
}

function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveVditorDistDir(): string | null {
  const candidates = [
    path.join(__dirname, '../../dist/vditor/dist'),
    path.join(__dirname, '../../public/vditor/dist'),
    path.join(process.cwd(), 'public/vditor/dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

function loadKatexCss(vditorDir: string | null, embedFonts: boolean): string {
  if (!vditorDir) return '';
  const katexCssPath = path.join(vditorDir, 'js/katex/katex.min.css');
  if (!fs.existsSync(katexCssPath)) return '';

  let css = fs.readFileSync(katexCssPath, 'utf-8');
  const fontsDir = path.join(vditorDir, 'js/katex/fonts');

  if (embedFonts) {
    css = css.replace(
      /url\(fonts\/([^)]+\.woff2)\)\s*format\("woff2"\)(?:,url\(fonts\/[^)]+\)\s*format\("[^"]+"\))*/g,
      (_match, fontFile: string) => {
        const fontPath = path.join(fontsDir, fontFile);
        if (fs.existsSync(fontPath)) {
          const b64 = fs.readFileSync(fontPath).toString('base64');
          return `url(data:font/woff2;base64,${b64}) format("woff2")`;
        }
        return _match;
      }
    );
  } else {
    const fontsBaseUrl = pathToFileURL(fontsDir + path.sep).href;
    css = css.replace(/url\(fonts\//g, `url(${fontsBaseUrl}`);
  }

  return css;
}

function loadHljsCss(vditorDir: string | null, theme: 'light' | 'dark'): string {
  if (!vditorDir) return '';
  const styleName = theme === 'dark' ? 'atom-one-dark.min.css' : 'github.min.css';
  const cssPath = path.join(vditorDir, 'js/highlight.js/styles', styleName);
  if (!fs.existsSync(cssPath)) return '';
  return fs.readFileSync(cssPath, 'utf-8');
}

function buildStandaloneHTML(
  title: string,
  bodyHtml: string,
  options: { theme: 'light' | 'dark'; baseHref?: string; embedFonts: boolean; forPrint?: boolean }
): string {
  const { theme, baseHref, embedFonts, forPrint } = options;
  const vditorDir = resolveVditorDistDir();
  const katexCss = loadKatexCss(vditorDir, embedFonts);
  const hljsCss = loadHljsCss(vditorDir, theme);
  const isDark = theme === 'dark' && !forPrint;

  const baseTag = baseHref ? `<base href="${escapeHtml(baseHref)}">` : '';

  return `<!DOCTYPE html>
<html lang="zh-CN" class="${isDark ? 'dark' : 'light'}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${baseTag}
  <title>${escapeHtml(title)}</title>
  <style>
    ${katexCss}
    ${hljsCss}
    :root {
      color-scheme: ${isDark ? 'dark' : 'light'};
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background-color: ${isDark ? '#18181b' : '#ffffff'};
      color: ${isDark ? '#f4f4f5' : '#1e293b'};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      line-height: 1.75;
      -webkit-font-smoothing: antialiased;
    }
    .mf-export-page {
      max-width: ${forPrint ? '100%' : '880px'};
      margin: ${forPrint ? '0' : '40px auto'};
      padding: ${forPrint ? '0 8px' : '0 32px 48px'};
    }
    h1, h2, h3, h4, h5, h6 {
      margin-top: 24px;
      margin-bottom: 14px;
      font-weight: 600;
      line-height: 1.3;
      color: ${isDark ? '#ffffff' : '#0f172a'};
    }
    h1 { font-size: 2em; border-bottom: 1px solid ${isDark ? '#2e2e33' : '#e2e8f0'}; padding-bottom: 0.3em; }
    h2 { font-size: 1.5em; border-bottom: 1px solid ${isDark ? '#2e2e33' : '#e2e8f0'}; padding-bottom: 0.25em; }
    p { margin: 10px 0; }
    a { color: ${isDark ? '#38bdf8' : '#0284c7'}; text-decoration: none; }
    a:hover { text-decoration: underline; }
    code:not(pre code) {
      font-family: ui-monospace, "Cascadia Code", "Fira Code", Consolas, monospace;
      padding: 2px 6px;
      font-size: 86%;
      border-radius: 4px;
      background-color: ${isDark ? '#27273a' : '#f1f5f9'};
      color: ${isDark ? '#f472b6' : '#0284c7'};
      border: 1px solid ${isDark ? '#3f3f46' : '#e2e8f0'};
    }
    pre {
      position: relative;
      padding: 14px 16px;
      margin: 16px 0;
      overflow-x: auto;
      font-size: 13.5px;
      line-height: 1.65;
      background-color: ${isDark ? '#202127' : '#f8fafc'};
      border: 1px solid ${isDark ? '#3f3f46' : '#e2e8f0'};
      border-radius: 8px;
    }
    pre code {
      background: transparent !important;
      border: none !important;
      padding: 0 !important;
      font-family: ui-monospace, "Cascadia Code", "Fira Code", Consolas, monospace;
      color: ${isDark ? '#f4f4f5' : '#1e293b'};
    }
    .vditor-linenumber__rows { display: none; }
    blockquote {
      margin: 14px 0;
      padding: 10px 16px;
      color: ${isDark ? '#e4e4e7' : '#1e293b'};
      background-color: ${isDark ? 'rgba(56, 189, 248, 0.08)' : '#f0f9ff'};
      border-left: 4px solid ${isDark ? '#38bdf8' : '#0284c7'};
      border-radius: 0 6px 6px 0;
    }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 16px 0;
      border: 1px solid ${isDark ? '#3f3f46' : '#cbd5e1'};
    }
    th, td {
      border: 1px solid ${isDark ? '#2e2e33' : '#e2e8f0'};
      padding: 8px 14px;
      text-align: left;
    }
    th {
      background-color: ${isDark ? '#24242c' : '#f8fafc'};
      color: ${isDark ? '#ffffff' : '#0f172a'};
      font-weight: 600;
    }
    tr:nth-child(even) td {
      background-color: ${isDark ? '#16161b' : '#f8fafc'};
    }
    hr {
      border: none;
      border-top: 1px solid ${isDark ? '#3f3f46' : '#e2e8f0'};
      margin: 24px 0;
    }
    img { max-width: 100%; height: auto; border-radius: 6px; }
    ul, ol { padding-left: 1.8em; margin: 10px 0; }
    .vditor-task { list-style: none; }
    .language-mermaid {
      display: flex;
      justify-content: center;
      padding: 12px 0;
      overflow-x: auto;
    }
    .language-mermaid svg { max-width: 100%; height: auto; }
    .katex { color: ${isDark ? '#f8fafc' : '#0f172a'}; }
    @media print {
      pre, blockquote, table, .language-mermaid { break-inside: avoid; }
      h1, h2, h3, h4 { break-after: avoid; }
    }
  </style>
</head>
<body>
  <article class="mf-export-page vditor-reset">
    ${bodyHtml}
  </article>
</body>
</html>`;
}

async function withOffscreenRenderWindow<T>(
  html: string,
  options: { width: number; height: number; backgroundColor: string },
  fn: (offscreenWin: BrowserWindow) => Promise<T>
): Promise<T> {
  const tempPath = path.join(os.tmpdir(), `markforge-export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.html`);
  await fs.promises.writeFile(tempPath, html, 'utf-8');

  const offscreenWin = new BrowserWindow({
    width: options.width,
    height: options.height,
    show: false,
    frame: false,
    enableLargerThanScreen: true,
    backgroundColor: options.backgroundColor,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  try {
    await offscreenWin.loadFile(tempPath);
    await offscreenWin.webContents.executeJavaScript(
      'document.fonts ? document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 80)))) : Promise.resolve()'
    );
    return await fn(offscreenWin);
  } finally {
    if (!offscreenWin.isDestroyed()) {
      offscreenWin.destroy();
    }
    fs.promises.unlink(tempPath).catch(() => {});
  }
}

async function captureFullDocumentPng(offscreenWin: BrowserWindow, width: number): Promise<Buffer> {
  const metrics = await offscreenWin.webContents.executeJavaScript(`(() => {
    const doc = document.documentElement;
    const body = document.body;
    const scrollHeight = Math.max(doc.scrollHeight, body.scrollHeight, 200);
    return { scrollHeight, dpr: window.devicePixelRatio || 1 };
  })()`);

  const cssWidth = width;
  const totalCssHeight = Math.max(100, Math.ceil(metrics.scrollHeight));
  const sliceCssHeight = 1200;

  if (totalCssHeight <= sliceCssHeight) {
    offscreenWin.setContentSize(cssWidth, totalCssHeight);
    await offscreenWin.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)))');
    const img = await offscreenWin.webContents.capturePage();
    return img.toPNG();
  }

  offscreenWin.setContentSize(cssWidth, sliceCssHeight);
  await offscreenWin.webContents.executeJavaScript('new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)))');

  const chunks: { buf: Buffer; widthPx: number; heightPx: number }[] = [];
  let y = 0;

  while (y < totalCssHeight) {
    const remainingCss = totalCssHeight - y;
    const stepCss = Math.min(sliceCssHeight, remainingCss);

    if (stepCss < sliceCssHeight) {
      offscreenWin.setContentSize(cssWidth, stepCss);
    }

    await offscreenWin.webContents.executeJavaScript(
      `window.scrollTo(0, ${y}); new Promise(r => requestAnimationFrame(() => setTimeout(r, 40)))`
    );

    const actualScrollY: number = await offscreenWin.webContents.executeJavaScript('window.scrollY');
    const captured = await offscreenWin.webContents.capturePage();
    const size = captured.getSize();
    const bitmap = captured.toBitmap();
    const pixelScale = Math.sqrt(bitmap.length / Math.max(1, 4 * size.width * size.height));
    const pixelWidth = Math.max(1, Math.round(size.width * pixelScale));
    const pixelHeight = Math.max(1, Math.round(bitmap.length / (4 * pixelWidth)));

    // 接近页面底部时浏览器可能钳制 scrollY，裁剪顶部重叠区域避免接缝重复
    const overlapCss = Math.max(0, y - actualScrollY);
    const trimTopPx = Math.min(pixelHeight - 1, Math.round((overlapCss / Math.max(1, stepCss)) * pixelHeight));
    const stride = pixelWidth * 4;
    const slicedBuf = trimTopPx > 0 ? bitmap.subarray(trimTopPx * stride) : bitmap;

    chunks.push({
      buf: slicedBuf,
      widthPx: pixelWidth,
      heightPx: pixelHeight - trimTopPx,
    });

    y += stepCss;
  }

  const finalWidth = chunks[0].widthPx;
  const finalHeight = chunks.reduce((sum, c) => sum + c.heightPx, 0);
  const combined = Buffer.concat(chunks.map(c => c.buf));

  return nativeImage.createFromBitmap(combined, { width: finalWidth, height: finalHeight }).toPNG();
}

/**
 * 注册文档多格式导出（PDF / HTML / PNG 长图 / 知识卡片 / 文本）与富文本剪贴板 IPC 处理器
 */
export function registerExportIpc(getMainWindow: () => BrowserWindow | null) {
  ipcMain.handle('export:pdf', async (event, defaultTitle: string, options?: ExportRenderOptions) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win) return null;
    const result = await dialog.showSaveDialog(win, {
      title: '导出为 PDF 文档',
      defaultPath: `${defaultTitle || 'Document'}.pdf`,
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return null;

    if (options?.htmlContent) {
      const fullHTML = buildStandaloneHTML(defaultTitle || 'Document', options.htmlContent, {
        theme: 'light',
        baseHref: options.baseHref,
        embedFonts: true,
        forPrint: true,
      });

      const pdfData = await withOffscreenRenderWindow(
        fullHTML,
        { width: 960, height: 1200, backgroundColor: '#ffffff' },
        (offscreenWin) =>
          offscreenWin.webContents.printToPDF({
            printBackground: true,
            pageSize: 'A4',
            margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 },
          })
      );
      await fs.promises.writeFile(result.filePath, pdfData);
      return result.filePath;
    }

    const pdfData = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 },
    });
    await fs.promises.writeFile(result.filePath, pdfData);
    return result.filePath;
  });

  ipcMain.handle(
    'export:html',
    async (event, defaultTitle: string, htmlContent: string, options?: ExportRenderOptions) => {
      const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
      if (!win) return null;
      const result = await dialog.showSaveDialog(win, {
        title: '导出为 HTML 网页',
        defaultPath: `${defaultTitle || 'Document'}.html`,
        filters: [{ name: 'HTML 网页', extensions: ['html'] }],
      });
      if (result.canceled || !result.filePath) return null;

      const fullHTML = buildStandaloneHTML(defaultTitle || 'Document', htmlContent || '', {
        theme: options?.theme || 'light',
        baseHref: options?.baseHref,
        embedFonts: true,
        forPrint: false,
      });

      await fs.promises.writeFile(result.filePath, fullHTML, 'utf-8');
      return result.filePath;
    }
  );

  ipcMain.handle('export:image', async (event, defaultTitle: string, options?: ExportRenderOptions) => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win) return null;
    const result = await dialog.showSaveDialog(win, {
      title: '导出为长图 (PNG)',
      defaultPath: `${defaultTitle || 'Document'}.png`,
      filters: [{ name: 'PNG 图片', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) return null;

    if (options?.htmlContent) {
      const theme = options.theme || 'dark';
      const renderWidth = options.width || 960;
      const fullHTML = buildStandaloneHTML(defaultTitle || 'Document', options.htmlContent, {
        theme,
        baseHref: options.baseHref,
        embedFonts: true,
        forPrint: false,
      });

      const pngBuffer = await withOffscreenRenderWindow(
        fullHTML,
        { width: renderWidth, height: 1200, backgroundColor: theme === 'dark' ? '#18181b' : '#ffffff' },
        (offscreenWin) => captureFullDocumentPng(offscreenWin, renderWidth)
      );
      await fs.promises.writeFile(result.filePath, pngBuffer);
      return result.filePath;
    }

    const image = await win.webContents.capturePage();
    await fs.promises.writeFile(result.filePath, image.toPNG());
    return result.filePath;
  });

  ipcMain.handle('export:text', async (event, defaultTitle: string, content: string, ext = 'txt') => {
    const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
    if (!win) return null;
    const filterName = ext === 'md' ? 'Markdown 文档' : '纯文本文件';
    const result = await dialog.showSaveDialog(win, {
      title: `导出为 ${filterName}`,
      defaultPath: `${defaultTitle || 'Document'}.${ext}`,
      filters: [{ name: filterName, extensions: [ext] }],
    });
    if (result.canceled || !result.filePath) return null;

    await fs.promises.writeFile(result.filePath, content, 'utf-8');
    return result.filePath;
  });

  ipcMain.handle('system:copyRichText', (_event, html: string, text: string) => {
    clipboard.write({ html: html || '', text: text || '' });
    return true;
  });

  ipcMain.handle(
    'export:cards',
    async (
      event,
      defaultTitle: string,
      cardsHtml: string[],
      options?: { theme?: 'light' | 'dark'; baseHref?: string; width?: number }
    ) => {
      const win = BrowserWindow.fromWebContents(event.sender) || getMainWindow();
      if (!win || !Array.isArray(cardsHtml) || cardsHtml.length === 0) return null;

      const result = await dialog.showOpenDialog(win, {
        title: '选择知识卡片导出文件夹',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;

      const targetDir = result.filePaths[0];
      const safeTitle = (defaultTitle || 'Card').replace(/[\\/:*?"<>|]/g, '_');
      const theme = options?.theme || 'light';
      const width = options?.width || 620;
      const savedPaths: string[] = [];

      for (let i = 0; i < cardsHtml.length; i++) {
        const fullHTML = buildStandaloneHTML(`${safeTitle}-${i + 1}`, cardsHtml[i], {
          theme,
          baseHref: options?.baseHref,
          embedFonts: true,
          forPrint: false,
        });
        const pngBuffer = await withOffscreenRenderWindow(
          fullHTML,
          { width, height: 900, backgroundColor: theme === 'dark' ? '#18181b' : '#ffffff' },
          (offscreenWin) => captureFullDocumentPng(offscreenWin, width)
        );
        const outFile = path.join(targetDir, `${safeTitle}-card-${String(i + 1).padStart(2, '0')}.png`);
        await fs.promises.writeFile(outFile, pngBuffer);
        savedPaths.push(outFile);
      }

      return savedPaths;
    }
  );
}
