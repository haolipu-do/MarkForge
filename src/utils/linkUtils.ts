/**
 * @file src/utils/linkUtils.ts
 * @description 提供编辑器超链接/锚点信息提取、章节标题平滑跳转定位及外部链接安全打开能力
 * @module 链接与导航工具模块
 */
export interface ExtractedLinkInfo {
  href: string;
  text: string;
  isInternal: boolean;
}

/**
 * 从标准 `<a>` 标签、Vditor IR `[data-type="a"]` 节点或兜底 `[data-href]` 元素中提取链接地址与文本。
 */
export function extractLinkInfo(target: HTMLElement | null): ExtractedLinkInfo | null {
  if (!target) return null;

  const aTag = target.closest('a');
  if (aTag) {
    const rawHref = aTag.getAttribute('href') || aTag.getAttribute('data-href') || '';
    const text = aTag.textContent?.trim() || '';
    return { href: rawHref, text, isInternal: rawHref.startsWith('#') };
  }

  const irLinkNode = target.closest('[data-type="a"]');
  if (irLinkNode) {
    const marker = irLinkNode.querySelector('.vditor-ir__marker--link');
    let href = marker?.textContent?.trim() || '';
    if (href.startsWith('(') && href.endsWith(')')) {
      href = href.slice(1, -1).trim();
    }
    const textClone = irLinkNode.cloneNode(true) as HTMLElement;
    textClone.querySelectorAll('.vditor-ir__marker').forEach(m => m.remove());
    const text = textClone.textContent?.trim() || '';
    return { href, text: text || href, isInternal: href.startsWith('#') };
  }

  const dataHrefEl = target.closest('[data-href]');
  if (dataHrefEl) {
    const href = dataHrefEl.getAttribute('data-href') || '';
    const text = dataHrefEl.textContent?.trim() || '';
    return { href, text, isInternal: href.startsWith('#') };
  }

  return null;
}

/**
 * 归一化标题与锚点文本：统一剔除中英文标点（顿号、全角括号、破折号等）、零宽字符及空白，并转为小写
 */
export function normalizeAnchorText(str: string): string {
  return (str || '')
    .replace(/\u200B/g, '')
    .replace(
      /[\s\-_.*+?^${}()[\]\\/#:：,，、.。!！?？"“”'‘’`~（）【】《》〈〉「」『』〔〕—–―·；]+/g,
      ''
    )
    .trim()
    .toLowerCase();
}

function stripVditorHeadingIdDecoration(id: string): string {
  return id.replace(/^(?:wysiwyg|ir|preview)-/i, '').replace(/_\d+$/, '');
}

function getCleanHeadingText(headingEl: HTMLElement): string {
  const clone = headingEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.vditor-ir__marker--heading, .vditor-anchor').forEach((m) => m.remove());
  return (clone.textContent || '').replace(/\u200B/g, '').trim();
}

function findScrollableAncestor(startEl: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = startEl;
  while (cur && cur !== document.body) {
    const style = window.getComputedStyle(cur);
    const canScrollY =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      cur.scrollHeight > cur.clientHeight + 2;
    if (canScrollY) return cur;
    if (cur.classList.contains('vditor')) break;
    cur = cur.parentElement;
  }
  return startEl;
}

/**
 * 清理 Markdown 行内修饰语法（反引号、加粗、删除线、链接地址、转义符），供大纲显示与文本比对使用
 */
export function stripMarkdownInlineSyntax(raw: string): string {
  return (raw || '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/~~([^~]*)~~/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|\s)\*([^*]+)\*(?=\s|$)/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!~])/g, '$1')
    .replace(/[`~]/g, '')
    .trim();
}

/**
 * 在启用 `content-visibility: auto` 的超大文档中精确测量并滚动至目标元素位置，随后高亮短暂提示
 */
export function scrollElementIntoEditorView(
  targetEl: HTMLElement,
  scrollContainer: HTMLElement,
  topOffsetPx = 20
): void {
  const scrollRoot = findScrollableAncestor(scrollContainer);
  const hadReveal = scrollRoot.classList.contains('mf-reveal-cv');
  if (!hadReveal) {
    scrollRoot.classList.add('mf-reveal-cv');
  }

  const containerRect = scrollRoot.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();
  const relativeTop = targetRect.top - containerRect.top + scrollRoot.scrollTop;
  const targetTop = Math.max(0, relativeTop - topOffsetPx);
  const jumpDistance = Math.abs(targetTop - scrollRoot.scrollTop);

  scrollRoot.scrollTo({
    top: targetTop,
    behavior: jumpDistance > 800 ? 'auto' : 'smooth',
  });

  if (!hadReveal) {
    requestAnimationFrame(() => {
      if (jumpDistance > 800) {
        const settleDiff =
          targetEl.getBoundingClientRect().top - scrollRoot.getBoundingClientRect().top - topOffsetPx;
        if (Math.abs(settleDiff) > 4) {
          scrollRoot.scrollTop = Math.max(0, scrollRoot.scrollTop + settleDiff);
        }
      }
      scrollRoot.classList.remove('mf-reveal-cv');
    });
  }

  targetEl.style.transition =
    'background-color 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s cubic-bezier(0.4, 0, 0.2, 1), border-radius 0.3s ease';
  targetEl.style.backgroundColor = 'rgba(56, 189, 248, 0.25)';
  targetEl.style.boxShadow = '0 0 0 4px rgba(56, 189, 248, 0.15)';
  targetEl.style.borderRadius = '6px';
  setTimeout(() => {
    if (targetEl) {
      targetEl.style.backgroundColor = '';
      targetEl.style.boxShadow = '';
    }
  }, 1800);
}

function findCustomHtmlAnchorTarget(targetContainer: HTMLElement, rawAnchor: string): HTMLElement | null {
  if (!rawAnchor) return null;
  const targetLower = rawAnchor.toLowerCase();
  const candidates = targetContainer.querySelectorAll<HTMLElement>(
    '[data-type="html-inline"], [data-type="html-block"], .vditor-ir__marker--html'
  );
  for (const el of Array.from(candidates)) {
    const htmlSnippet = el.textContent || '';
    const attrMatches = htmlSnippet.matchAll(/\b(?:id|name)\s*=\s*["']([^"']+)["']/gi);
    for (const m of attrMatches) {
      if (m[1] && m[1].trim().toLowerCase() === targetLower) {
        const block = (el.closest('[data-block="0"]') as HTMLElement | null) || el;
        const next = block.nextElementSibling as HTMLElement | null;
        if (next && /^(H[1-6])$/.test(next.tagName)) {
          return next;
        }
        return block;
      }
    }
  }
  return null;
}

/**
 * 平滑滚动编辑区容器至匹配的标题锚点或标题文本位置，并对目标标题执行短暂高亮提示。
 */
export function scrollToHeadingByAnchor(
  targetHref: string,
  linkText: string | undefined,
  targetContainer: HTMLElement | null
): boolean {
  if (!targetContainer) return false;

  let rawAnchor = (targetHref || '').trim();
  if (rawAnchor.startsWith('#')) {
    rawAnchor = rawAnchor.slice(1).trim();
  }
  try {
    rawAnchor = decodeURIComponent(rawAnchor);
  } catch {
    // 保留原始锚点文本
  }

  const anchorWithoutDupSuffix = rawAnchor.replace(/-\d+$/, '');
  const cleanAnchor = normalizeAnchorText(rawAnchor);
  const cleanAnchorBase = normalizeAnchorText(anchorWithoutDupSuffix);
  const cleanLinkText = normalizeAnchorText(linkText || '');

  const domHeadings = Array.from(
    targetContainer.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6, [data-type="heading"]')
  );
  const idTargets = Array.from(
    targetContainer.querySelectorAll<HTMLElement>('[id], a[name]')
  );

  let targetEl: HTMLElement | null = null;

  // 1. 直接匹配元素 id / data-id / name（包含剔除 Vditor 前后缀后的 id）
  if (rawAnchor) {
    const allWithId = [...domHeadings, ...idTargets];
    targetEl =
      allWithId.find((el) => {
        const rawId = el.getAttribute('id') || el.getAttribute('data-id') || el.getAttribute('name') || '';
        if (!rawId) return false;
        const strippedId = stripVditorHeadingIdDecoration(rawId);
        return (
          rawId.toLowerCase() === rawAnchor.toLowerCase() ||
          strippedId.toLowerCase() === rawAnchor.toLowerCase() ||
          normalizeAnchorText(strippedId) === cleanAnchor
        );
      }) || null;
  }

  // 2. 匹配 Vditor 中以源码文本呈现的内联/块级 HTML 锚点（如 <a id="..."></a> / <span id="...">）
  if (!targetEl && rawAnchor) {
    targetEl = findCustomHtmlAnchorTarget(targetContainer, rawAnchor);
  }

  // 3. 精确匹配归一化后的标题文本（兼容 GitHub 去重尾标 -1/-2）
  if (!targetEl && domHeadings.length > 0 && (cleanAnchor || cleanLinkText)) {
    targetEl =
      domHeadings.find((h) => {
        const hText = normalizeAnchorText(getCleanHeadingText(h));
        if (!hText) return false;
        return Boolean(
          (cleanAnchor && hText === cleanAnchor) ||
            (cleanAnchorBase && hText === cleanAnchorBase) ||
            (cleanLinkText && hText === cleanLinkText)
        );
      }) || null;
  }

  // 4. 包含匹配（如锚点省略了序号或计数后缀）
  if (!targetEl && domHeadings.length > 0 && (cleanAnchor || cleanLinkText)) {
    targetEl =
      domHeadings.find((h) => {
        const hText = normalizeAnchorText(getCleanHeadingText(h));
        if (!hText) return false;
        return Boolean(
          (cleanAnchor && (hText.includes(cleanAnchor) || cleanAnchor.includes(hText))) ||
            (cleanAnchorBase && (hText.includes(cleanAnchorBase) || cleanAnchorBase.includes(hText))) ||
            (cleanLinkText && (hText.includes(cleanLinkText) || cleanLinkText.includes(hText)))
        );
      }) || null;
  }

  // 5. 多词段加权模糊匹配（解决章节序号、额外修饰词差异）
  if (!targetEl && domHeadings.length > 0 && rawAnchor) {
    const tokens = rawAnchor
      .split(/[\s\-_/#:：,，、.。()（）【】《》]+/)
      .map((t) => normalizeAnchorText(t))
      .filter((t) => t.length >= 2);

    if (tokens.length > 0) {
      const totalWeight = tokens.reduce((acc, t) => acc + t.length, 0);
      let bestScore = 0;
      let bestHeading: HTMLElement | null = null;

      for (const h of domHeadings) {
        const hText = normalizeAnchorText(getCleanHeadingText(h));
        if (!hText) continue;
        let matchedWeight = 0;
        for (const t of tokens) {
          if (hText.includes(t)) matchedWeight += t.length;
        }
        const ratio = matchedWeight / totalWeight;
        if (ratio >= 0.6 && matchedWeight > bestScore) {
          bestScore = matchedWeight;
          bestHeading = h;
        }
      }
      targetEl = bestHeading;
    }
  }

  if (!targetEl) return false;

  scrollElementIntoEditorView(targetEl, targetContainer, 24);
  return true;
}

/**
 * 通过 Electron 外链处理器或浏览器降级方案打开外部 URL
 */
export function openExternalLink(href: string) {
  if (window.electronAPI?.openExternal) {
    window.electronAPI.openExternal(href);
  } else if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) {
    window.open(href, '_blank');
  }
}
