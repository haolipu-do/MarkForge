/**
 * @file src/utils/richPublishFormatter.ts
 * @description 公众号 / 知乎内联样式富文本排版引擎与 3:4 / 1:1 社交知识卡片 HTML 构建器
 * @module 出版与分发模块
 */

export type PublishThemeId = 'geek-sky' | 'wechat-classic' | 'zhihu-clean' | 'warm-amber';

export interface PublishThemeConfig {
  id: PublishThemeId;
  name: string;
  desc: string;
  accent: string;
  accentSoft: string;
  text: string;
  heading: string;
  muted: string;
  border: string;
  codeBg: string;
  inlineCodeBg: string;
  inlineCodeText: string;
  cardBg: string;
}

export const PUBLISH_THEMES: PublishThemeConfig[] = [
  {
    id: 'geek-sky',
    name: '极客天空蓝',
    desc: '现代技术专栏与研发笔记',
    accent: '#0284c7',
    accentSoft: '#f0f9ff',
    text: '#1e293b',
    heading: '#0f172a',
    muted: '#64748b',
    border: '#cbd5e1',
    codeBg: '#f8fafc',
    inlineCodeBg: '#f1f5f9',
    inlineCodeText: '#0369a1',
    cardBg: '#ffffff',
  },
  {
    id: 'wechat-classic',
    name: '公众号翠绿',
    desc: '经典长文阅读舒适行距',
    accent: '#07c160',
    accentSoft: '#f2fbf6',
    text: '#2c3e50',
    heading: '#1a1a1a',
    muted: '#7f8c8d',
    border: '#dfe6e9',
    codeBg: '#f7f9fa',
    inlineCodeBg: '#eefaf3',
    inlineCodeText: '#069a4c',
    cardBg: '#ffffff',
  },
  {
    id: 'zhihu-clean',
    name: '知乎学术蓝',
    desc: '严谨报告与结构化评测',
    accent: '#056de8',
    accentSoft: '#f4f8ff',
    text: '#191b1f',
    heading: '#121212',
    muted: '#646464',
    border: '#ebebeb',
    codeBg: '#f6f6f6',
    inlineCodeBg: '#f3f5f8',
    inlineCodeText: '#056de8',
    cardBg: '#ffffff',
  },
  {
    id: 'warm-amber',
    name: '暖阳质感橙',
    desc: '人文随笔与知识卡片风',
    accent: '#d97706',
    accentSoft: '#fffbeb',
    text: '#292524',
    heading: '#1c1917',
    muted: '#78716c',
    border: '#e7e5e4',
    codeBg: '#fafaf9',
    inlineCodeBg: '#fef3c7',
    inlineCodeText: '#b45309',
    cardBg: '#fffdf9',
  },
];

export function getPublishTheme(themeId: PublishThemeId): PublishThemeConfig {
  return PUBLISH_THEMES.find(t => t.id === themeId) || PUBLISH_THEMES[0];
}

/**
 * Converts rendered Markdown HTML into inline-styled HTML safe for pasting into
 * WeChat Official Account, Zhihu, Feishu, and other rich-text editors that strip `<style>` tags.
 */
export function formatHtmlForPublish(
  rawHtml: string,
  themeId: PublishThemeId,
  options: { convertLinksToFootnotes?: boolean } = {}
): { html: string; plainText: string; footnoteCount: number } {
  const theme = getPublishTheme(themeId);
  const root = document.createElement('div');
  root.innerHTML = rawHtml || '';

  root.querySelectorAll('.vditor-copy, .vditor-linenumber__rows').forEach(el => el.remove());

  root.querySelectorAll<HTMLElement>('h1').forEach(el => {
    el.setAttribute(
      'style',
      `margin:26px 0 14px;padding-bottom:8px;font-size:22px;font-weight:700;line-height:1.35;color:${theme.heading};border-bottom:2px solid ${theme.accent};`
    );
  });
  root.querySelectorAll<HTMLElement>('h2').forEach(el => {
    el.setAttribute(
      'style',
      `margin:24px 0 12px;padding-left:10px;font-size:19px;font-weight:700;line-height:1.4;color:${theme.heading};border-left:4px solid ${theme.accent};`
    );
  });
  root.querySelectorAll<HTMLElement>('h3, h4, h5, h6').forEach(el => {
    el.setAttribute(
      'style',
      `margin:18px 0 10px;font-size:16px;font-weight:700;line-height:1.45;color:${theme.heading};`
    );
  });
  root.querySelectorAll<HTMLElement>('p').forEach(el => {
    el.setAttribute(
      'style',
      `margin:0 0 14px;font-size:15px;line-height:1.8;color:${theme.text};letter-spacing:0.2px;`
    );
  });
  root.querySelectorAll<HTMLElement>('strong').forEach(el => {
    el.setAttribute('style', `font-weight:700;color:${theme.heading};`);
  });
  root.querySelectorAll<HTMLElement>('blockquote').forEach(el => {
    el.setAttribute(
      'style',
      `margin:16px 0;padding:12px 16px;background-color:${theme.accentSoft};border-left:4px solid ${theme.accent};border-radius:0 6px 6px 0;color:${theme.text};font-size:14.5px;line-height:1.75;`
    );
  });
  root.querySelectorAll<HTMLElement>('pre').forEach(el => {
    el.setAttribute(
      'style',
      `margin:16px 0;padding:14px 16px;background-color:${theme.codeBg};border:1px solid ${theme.border};border-radius:8px;overflow-x:auto;font-family:Consolas,Monaco,'Courier New',monospace;font-size:13px;line-height:1.6;color:${theme.heading};`
    );
  });
  root.querySelectorAll<HTMLElement>('code').forEach(el => {
    if (el.closest('pre')) {
      el.setAttribute(
        'style',
        `background:transparent;border:none;padding:0;font-family:Consolas,Monaco,'Courier New',monospace;font-size:13px;color:inherit;`
      );
    } else {
      el.setAttribute(
        'style',
        `padding:2px 6px;margin:0 2px;background-color:${theme.inlineCodeBg};color:${theme.inlineCodeText};border-radius:4px;font-family:Consolas,Monaco,'Courier New',monospace;font-size:13.5px;`
      );
    }
  });
  root.querySelectorAll<HTMLElement>('ul, ol').forEach(el => {
    el.setAttribute(
      'style',
      `margin:10px 0 14px;padding-left:22px;font-size:15px;line-height:1.8;color:${theme.text};`
    );
  });
  root.querySelectorAll<HTMLElement>('li').forEach(el => {
    el.setAttribute('style', 'margin:4px 0;');
  });
  root.querySelectorAll<HTMLElement>('table').forEach(el => {
    el.setAttribute(
      'style',
      `width:100%;margin:16px 0;border-collapse:collapse;font-size:14px;border:1px solid ${theme.border};`
    );
  });
  root.querySelectorAll<HTMLElement>('th').forEach(el => {
    el.setAttribute(
      'style',
      `padding:8px 12px;border:1px solid ${theme.border};background-color:${theme.accentSoft};color:${theme.heading};font-weight:700;text-align:left;`
    );
  });
  root.querySelectorAll<HTMLElement>('td').forEach(el => {
    el.setAttribute(
      'style',
      `padding:8px 12px;border:1px solid ${theme.border};color:${theme.text};text-align:left;`
    );
  });
  root.querySelectorAll<HTMLElement>('hr').forEach(el => {
    el.setAttribute('style', `border:none;border-top:1px solid ${theme.border};margin:24px 0;`);
  });
  root.querySelectorAll<HTMLImageElement>('img').forEach(img => {
    const existingW = img.style.width || '';
    const widthRule = existingW ? `width:${existingW};` : '';
    img.setAttribute(
      'style',
      `display:block;margin:14px auto;max-width:100%;${widthRule}height:auto;border-radius:6px;`
    );
  });

  const footnotes: { index: number; text: string; href: string }[] = [];
  root.querySelectorAll<HTMLAnchorElement>('a').forEach(a => {
    const href = a.getAttribute('href') || '';
    const linkText = a.textContent?.trim() || href;
    if (options.convertLinksToFootnotes && /^https?:\/\//i.test(href)) {
      const idx = footnotes.length + 1;
      footnotes.push({ index: idx, text: linkText, href });
      const span = document.createElement('span');
      span.setAttribute('style', `color:${theme.accent};font-weight:500;`);
      span.innerHTML = `${linkText}<sup style="font-size:11px;color:${theme.muted};margin-left:2px;">[${idx}]</sup>`;
      a.replaceWith(span);
    } else {
      a.setAttribute('style', `color:${theme.accent};text-decoration:underline;word-break:break-all;`);
    }
  });

  if (footnotes.length > 0) {
    const footer = document.createElement('section');
    footer.setAttribute(
      'style',
      `margin-top:28px;padding-top:14px;border-top:1px dashed ${theme.border};font-size:13px;line-height:1.7;color:${theme.muted};`
    );
    const title = document.createElement('p');
    title.setAttribute('style', `margin:0 0 8px;font-weight:700;font-size:13.5px;color:${theme.heading};`);
    title.textContent = '参考链接';
    footer.appendChild(title);

    footnotes.forEach(fn => {
      const row = document.createElement('p');
      row.setAttribute('style', `margin:2px 0;word-break:break-all;color:${theme.muted};font-size:12.5px;`);
      row.textContent = `[${fn.index}] ${fn.text}: ${fn.href}`;
      footer.appendChild(row);
    });
    root.appendChild(footer);
  }

  const wrappedHtml = `<section data-markforge-publish="${theme.id}" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;font-size:15px;line-height:1.8;color:${theme.text};background-color:${theme.cardBg};padding:8px 4px;word-break:break-word;">${root.innerHTML}</section>`;
  const plainText = root.textContent?.trim() || '';

  return { html: wrappedHtml, plainText, footnoteCount: footnotes.length };
}

/**
 * Wraps a single slide/card's inline-styled HTML into a crisp social knowledge card layout
 * ready for PNG capture.
 */
export function buildKnowledgeCardBodyHtml(
  cardInlineHtml: string,
  options: {
    themeId: PublishThemeId;
    ratio: '3:4' | '1:1';
    index: number;
    total: number;
    author: string;
    docTitle: string;
  }
): string {
  const theme = getPublishTheme(options.themeId);
  const minHeightPx = options.ratio === '3:4' ? 720 : 540;

  return `
    <div style="width:100%;min-height:${minHeightPx}px;background:linear-gradient(155deg, ${theme.accentSoft} 0%, ${theme.cardBg} 38%, ${theme.cardBg} 100%);border:1px solid ${theme.border};border-radius:16px;padding:34px 32px 26px;display:flex;flex-direction:column;justify-content:space-between;box-sizing:border-box;">
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;padding-bottom:12px;border-bottom:1px solid ${theme.border};">
          <span style="font-size:12px;font-weight:700;color:${theme.accent};letter-spacing:0.8px;text-transform:uppercase;">${options.docTitle || 'MarkForge Note'}</span>
          <span style="font-size:12px;font-family:monospace;color:${theme.muted};">${String(options.index + 1).padStart(2, '0')} / ${String(options.total).padStart(2, '0')}</span>
        </div>
        <div>${cardInlineHtml}</div>
      </div>
      <div style="margin-top:26px;padding-top:14px;border-top:1px dashed ${theme.border};display:flex;align-items:center;justify-content:space-between;font-size:12px;color:${theme.muted};">
        <span>${options.author || '由 MarkForge 墨拓笔记排版生成'}</span>
        <span style="color:${theme.accent};font-weight:600;">MarkForge</span>
      </div>
    </div>
  `;
}
