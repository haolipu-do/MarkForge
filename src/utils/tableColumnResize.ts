/**
 * @file src/utils/tableColumnResize.ts
 * @description 基于 HTML 注释元数据（`<!-- mf-cols: ... -->`）解析、应用与持久化 Markdown 表格自定义百分比列宽工具
 * @module 表格编辑工具引擎
 */

const MF_TABLE_COLS_RE = /^<!--\s*mf-cols:\s*([0-9.,%\s]+)\s*-->$/i;
const META_BLOCK_ATTR = 'data-mf-table-cols-meta';
const TABLE_COLS_ATTR = 'data-mf-cols';

/**
 * 解析 `<!-- mf-cols: 15%,55%,30% -->` 注释中的列宽百分比数组
 */
export function parseTableColsComment(raw: string): number[] | null {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(MF_TABLE_COLS_RE);
  if (!match) return null;

  const parts = match[1]
    .split(',')
    .map(s => s.trim().replace(/%$/, ''))
    .filter(Boolean);

  if (parts.length < 2) return null;
  const nums = parts.map(p => Number.parseFloat(p));
  if (nums.some(n => !Number.isFinite(n) || n <= 0)) return null;

  return normalizeColumnPercentages(nums);
}

/**
 * 将列宽数组归一化为总和恰好为 100.0%（保留 1 位小数）的百分比列表
 */
export function normalizeColumnPercentages(rawWidths: number[], minPct = 4): number[] {
  if (rawWidths.length === 0) return [];
  const safe = rawWidths.map(w => (Number.isFinite(w) && w > 0 ? w : 1));
  const total = safe.reduce((acc, v) => acc + v, 0) || 1;

  const scaled = safe.map(w => Math.max(minPct, (w / total) * 100));
  const scaledTotal = scaled.reduce((acc, v) => acc + v, 0);
  const rounded = scaled.map(w => Math.round((w / scaledTotal) * 1000) / 10);

  const sumWithoutLast = rounded.slice(0, -1).reduce((acc, v) => acc + v, 0);
  rounded[rounded.length - 1] = Math.max(minPct, Math.round((100 - sumWithoutLast) * 10) / 10);
  return rounded;
}

/**
 * 格式化生成 `<!-- mf-cols: ... -->` 持久化注释文本
 */
export function formatTableColsComment(widths: number[]): string {
  const normalized = normalizeColumnPercentages(widths);
  return `<!-- mf-cols: ${normalized.map(w => `${w}%`).join(',')} -->`;
}

/**
 * 计算表格首行展开合并单元格后的逻辑列数
 */
export function getTableColumnCount(table: HTMLTableElement): number {
  const firstRow = table.rows?.[0];
  if (!firstRow) return 0;
  let count = 0;
  for (let i = 0; i < firstRow.cells.length; i++) {
    count += firstRow.cells[i].colSpan || 1;
  }
  return count;
}

/**
 * 查找紧邻在 `<table>` 之前的 `<!-- mf-cols: ... -->` 元数据节点（兼容原生 Comment 节点与 Vditor HTML 块）
 */
export function findPrecedingTableColsMeta(
  table: HTMLTableElement
): { widths: number[]; metaNode: ChildNode } | null {
  let prev: ChildNode | null = table.previousSibling;
  while (prev) {
    if (prev.nodeType === Node.TEXT_NODE && !prev.textContent?.trim()) {
      prev = prev.previousSibling;
      continue;
    }
    if (prev.nodeType === Node.COMMENT_NODE) {
      const widths = parseTableColsComment(`<!--${prev.textContent || ''}-->`);
      if (widths) return { widths, metaNode: prev };
      return null;
    }
    if (prev.nodeType === Node.ELEMENT_NODE) {
      const el = prev as HTMLElement;
      if (el.getAttribute('data-type') === 'html-block') {
        const rawText = (el.querySelector('code')?.textContent || el.textContent || '').trim();
        const widths = parseTableColsComment(rawText);
        if (widths) {
          el.setAttribute(META_BLOCK_ATTR, 'true');
          return { widths, metaNode: el };
        }
      }
      return null;
    }
    return null;
  }
  return null;
}

/**
 * 为单个 `<table>` 应用或清除 `<colgroup>` 百分比列宽与固定表格布局
 */
export function applyWidthsToTableElement(table: HTMLTableElement, widths: number[] | null): void {
  const colCount = getTableColumnCount(table);
  const existingColGroup = table.querySelector(':scope > colgroup');

  if (!widths || colCount < 2 || widths.length !== colCount) {
    existingColGroup?.remove();
    table.removeAttribute(TABLE_COLS_ATTR);
    if (table.style.tableLayout === 'fixed') {
      table.style.tableLayout = '';
    }
    return;
  }

  const normalized = normalizeColumnPercentages(widths);
  const colgroup = existingColGroup || document.createElement('colgroup');
  while (colgroup.children.length > normalized.length) {
    colgroup.lastElementChild?.remove();
  }
  while (colgroup.children.length < normalized.length) {
    colgroup.appendChild(document.createElement('col'));
  }

  normalized.forEach((pct, idx) => {
    const colEl = colgroup.children[idx] as HTMLElement;
    colEl.style.width = `${pct}%`;
  });

  if (!existingColGroup) {
    table.insertBefore(colgroup, table.firstChild);
  }
  table.setAttribute(TABLE_COLS_ATTR, normalized.map(w => `${w}%`).join(','));
  table.style.tableLayout = 'fixed';
}

/**
 * 扫描容器内所有表格及前置元数据注释块，统一还原自定义列宽并清理失效元数据标记
 */
export function applyTableColumnWidthsInContainer(container: HTMLElement | null): void {
  if (!container) return;

  container.querySelectorAll<HTMLTableElement>('table').forEach((table) => {
    const meta = findPrecedingTableColsMeta(table);
    applyWidthsToTableElement(table, meta?.widths ?? null);
  });

  // 清理因整表被删除而孤立残留的列宽元数据块
  container.querySelectorAll<HTMLElement>(`[data-type="html-block"][${META_BLOCK_ATTR}="true"]`).forEach((block) => {
    const nextEl = block.nextElementSibling;
    if (!nextEl || nextEl.tagName !== 'TABLE') {
      block.remove();
    }
  });
}

/**
 * 在编辑区或预览 DOM 中写入、更新或移除对应表格前的 `<!-- mf-cols: ... -->` 元数据节点
 */
export function persistTableColsToDom(table: HTMLTableElement, widths: number[] | null): void {
  const existing = findPrecedingTableColsMeta(table);

  if (!widths || widths.length !== getTableColumnCount(table)) {
    applyWidthsToTableElement(table, null);
    if (existing?.metaNode?.parentNode) {
      existing.metaNode.parentNode.removeChild(existing.metaNode);
    }
    return;
  }

  const normalized = normalizeColumnPercentages(widths);
  const commentText = formatTableColsComment(normalized);
  applyWidthsToTableElement(table, normalized);

  if (existing?.metaNode) {
    if (existing.metaNode.nodeType === Node.COMMENT_NODE) {
      existing.metaNode.textContent = ` mf-cols: ${normalized.map(w => `${w}%`).join(',')} `;
    } else if (existing.metaNode.nodeType === Node.ELEMENT_NODE) {
      const el = existing.metaNode as HTMLElement;
      const codeEl = el.querySelector('code');
      if (codeEl) codeEl.textContent = commentText;
      const previewEl = el.querySelector('.vditor-wysiwyg__preview, .vditor-ir__preview');
      if (previewEl) previewEl.innerHTML = commentText;
      el.setAttribute(META_BLOCK_ATTR, 'true');
    }
    return;
  }

  const parent = table.parentNode;
  if (!parent) return;

  const inWysiwyg = Boolean(table.closest('.vditor-wysiwyg'));
  const inIr = Boolean(table.closest('.vditor-ir'));

  if (inWysiwyg) {
    const block = document.createElement('div');
    block.className = 'vditor-wysiwyg__block';
    block.setAttribute('data-type', 'html-block');
    block.setAttribute('data-block', '0');
    block.setAttribute(META_BLOCK_ATTR, 'true');

    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = commentText;
    pre.appendChild(code);

    const preview = document.createElement('pre');
    preview.className = 'vditor-wysiwyg__preview';
    preview.setAttribute('data-render', '2');
    preview.innerHTML = commentText;

    block.appendChild(pre);
    block.appendChild(preview);
    parent.insertBefore(block, table);
  } else if (inIr) {
    const block = document.createElement('div');
    block.className = 'vditor-ir__node';
    block.setAttribute('data-type', 'html-block');
    block.setAttribute('data-block', '0');
    block.setAttribute(META_BLOCK_ATTR, 'true');

    const pre = document.createElement('pre');
    pre.className = 'vditor-ir__marker--pre vditor-ir__marker';
    const code = document.createElement('code');
    code.setAttribute('data-type', 'html-block');
    code.textContent = commentText;
    pre.appendChild(code);

    const preview = document.createElement('pre');
    preview.className = 'vditor-ir__preview';
    preview.setAttribute('data-render', '2');
    preview.innerHTML = commentText;

    block.appendChild(pre);
    block.appendChild(preview);
    parent.insertBefore(block, table);
  } else {
    parent.insertBefore(
      document.createComment(` mf-cols: ${normalized.map(w => `${w}%`).join(',')} `),
      table
    );
  }
}
