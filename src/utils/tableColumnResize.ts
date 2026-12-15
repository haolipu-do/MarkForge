/**
 * @file src/utils/tableColumnResize.ts
 * @description 基于 HTML 注释元数据（`<!-- mf-cols: ... -->`）解析、应用与持久化 Markdown 表格自定义百分比列宽工具
 * @module 表格编辑工具引擎
 */

const MF_TABLE_COLS_RE = /^<!--\s*mf-cols:\s*([0-9.,%\s]+?)(?:\s*;\s*w\s*=\s*(\d+)(?:px)?)?\s*-->$/i;
const META_BLOCK_ATTR = 'data-mf-table-cols-meta';
const TABLE_COLS_ATTR = 'data-mf-cols';
const TABLE_WIDTH_ATTR = 'data-mf-table-width';
export const TABLE_MIN_COL_WIDTH_PX = 130;

export interface ParsedTableColsMeta {
  widths: number[];
  totalWidthPx: number | null;
}

export interface TableHorizontalScrollMetrics {
  maxScrollX: number;
  scrollX: number;
  thumbWidthPx: number;
  thumbLeftPx: number;
}

/**
 * 计算宽表格横向滚动条滑块宽度与位置，统一做边界收敛
 */
export function computeTableHorizontalScrollMetrics(
  tableWidthPx: number,
  viewportWidthPx: number,
  rawScrollX: number
): TableHorizontalScrollMetrics {
  const maxScrollX = Math.max(0, Math.round(tableWidthPx - viewportWidthPx));
  const scrollX = Math.min(maxScrollX, Math.max(0, rawScrollX));
  if (maxScrollX <= 0 || viewportWidthPx <= 0) {
    return { maxScrollX: 0, scrollX: 0, thumbWidthPx: viewportWidthPx, thumbLeftPx: 0 };
  }
  const thumbWidthPx = Math.max(36, Math.min(viewportWidthPx, (viewportWidthPx / tableWidthPx) * viewportWidthPx));
  const availableTrack = Math.max(1, viewportWidthPx - thumbWidthPx);
  const thumbLeftPx = (scrollX / maxScrollX) * availableTrack;
  return { maxScrollX, scrollX, thumbWidthPx, thumbLeftPx };
}

/**
 * 解析 `<!-- mf-cols: 15%,55%,30%;w=1800 -->` 注释中的列宽百分比与可选总宽度元数据
 */
export function parseTableColsMeta(raw: string): ParsedTableColsMeta | null {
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

  const totalWidthPx = match[2] ? Number.parseInt(match[2], 10) : null;
  return {
    widths: normalizeColumnPercentages(nums),
    totalWidthPx: totalWidthPx && Number.isFinite(totalWidthPx) && totalWidthPx > 0 ? totalWidthPx : null,
  };
}

/**
 * 解析 `<!-- mf-cols: 15%,55%,30% -->` 注释中的列宽百分比数组
 */
export function parseTableColsComment(raw: string): number[] | null {
  return parseTableColsMeta(raw)?.widths ?? null;
}

/**
 * 将列宽数组归一化为总和恰好为 100.0%（保留 1 位小数）的百分比列表
 */
export function normalizeColumnPercentages(rawWidths: number[], minPct?: number): number[] {
  if (rawWidths.length === 0) return [];
  const effectiveMin = minPct ?? (rawWidths.length >= 5 ? 2.5 : 4);
  const safe = rawWidths.map(w => (Number.isFinite(w) && w > 0 ? w : 1));
  const total = safe.reduce((acc, v) => acc + v, 0) || 1;

  const scaled = safe.map(w => Math.max(effectiveMin, (w / total) * 100));
  const scaledTotal = scaled.reduce((acc, v) => acc + v, 0);
  const rounded = scaled.map(w => Math.round((w / scaledTotal) * 1000) / 10);

  const sumWithoutLast = rounded.slice(0, -1).reduce((acc, v) => acc + v, 0);
  rounded[rounded.length - 1] = Math.max(effectiveMin, Math.round((100 - sumWithoutLast) * 10) / 10);
  return rounded;
}

/**
 * 格式化生成 `<!-- mf-cols: ... -->` 持久化注释文本
 */
export function formatTableColsComment(widths: number[], totalWidthPx?: number | null): string {
  const normalized = normalizeColumnPercentages(widths);
  const pctStr = normalized.map(w => `${w}%`).join(',');
  if (totalWidthPx && Number.isFinite(totalWidthPx) && totalWidthPx > 0) {
    return `<!-- mf-cols: ${pctStr};w=${Math.round(totalWidthPx)} -->`;
  }
  return `<!-- mf-cols: ${pctStr} -->`;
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
): { widths: number[]; totalWidthPx: number | null; metaNode: ChildNode } | null {
  let prev: ChildNode | null = table.previousSibling;
  while (prev) {
    if (prev.nodeType === Node.TEXT_NODE && !prev.textContent?.trim()) {
      prev = prev.previousSibling;
      continue;
    }
    if (prev.nodeType === Node.COMMENT_NODE) {
      const parsed = parseTableColsMeta(`<!--${prev.textContent || ''}-->`);
      if (parsed) return { ...parsed, metaNode: prev };
      return null;
    }
    if (prev.nodeType === Node.ELEMENT_NODE) {
      const el = prev as HTMLElement;
      if (el.getAttribute('data-type') === 'html-block') {
        const rawText = (el.querySelector('code')?.textContent || el.textContent || '').trim();
        const parsed = parseTableColsMeta(rawText);
        if (parsed) {
          el.setAttribute(META_BLOCK_ATTR, 'true');
          return { ...parsed, metaNode: el };
        }
      }
      return null;
    }
    return null;
  }
  return null;
}

/**
 * 为单个 `<table>` 应用或清除首行单元格百分比列宽与固定表格布局
 * 注意：禁止向 Vditor 表格内注入 `<colgroup>`，否则 Lute 的 `VditorDOM2Md` / `VditorIRDOM2Md` 会把整张表格序列化为空串。
 */
export function applyWidthsToTableElement(
  table: HTMLTableElement,
  widths: number[] | null,
  totalWidthPx?: number | null
): void {
  const colCount = getTableColumnCount(table);
  // 清理历史版本或外部粘贴带入的 <colgroup>，避免切回源码模式时 Lute 丢弃整张表格
  table.querySelector(':scope > colgroup')?.remove();

  const firstRow = table.rows?.[0];
  if (!widths || colCount < 2 || widths.length !== colCount || !firstRow || firstRow.cells.length !== colCount) {
    if (firstRow) {
      Array.from(firstRow.cells).forEach((cell) => {
        if (cell.style.width) cell.style.width = '';
      });
    }
    table.removeAttribute(TABLE_COLS_ATTR);
    table.removeAttribute(TABLE_WIDTH_ATTR);
    if (table.style.tableLayout === 'fixed') {
      table.style.tableLayout = '';
    }
    if (table.style.width) {
      table.style.width = '';
    }
    if (table.style.minWidth) {
      table.style.minWidth = '';
    }
    return;
  }

  const normalized = normalizeColumnPercentages(widths);
  normalized.forEach((pct, idx) => {
    const cellEl = firstRow.cells[idx] as HTMLElement | undefined;
    if (cellEl) {
      cellEl.style.width = `${pct}%`;
    }
  });

  const minTotalByCols = colCount * TABLE_MIN_COL_WIDTH_PX;
  const cleanTotalW =
    totalWidthPx && Number.isFinite(totalWidthPx) && totalWidthPx > minTotalByCols
      ? Math.round(totalWidthPx)
      : null;

  table.setAttribute(TABLE_COLS_ATTR, normalized.map(w => `${w}%`).join(','));
  table.style.tableLayout = 'fixed';
  if (cleanTotalW) {
    table.setAttribute(TABLE_WIDTH_ATTR, String(cleanTotalW));
    table.style.width = `max(100%, ${cleanTotalW}px)`;
    table.style.minWidth = `max(100%, ${cleanTotalW}px)`;
  } else {
    table.removeAttribute(TABLE_WIDTH_ATTR);
    table.style.width = '';
    table.style.minWidth = `max(100%, ${minTotalByCols}px)`;
  }
}

/**
 * 扫描容器内所有表格及前置元数据注释块，统一还原自定义列宽并清理失效元数据标记
 */
export function applyTableColumnWidthsInContainer(container: HTMLElement | null): void {
  if (!container) return;

  container.querySelectorAll<HTMLTableElement>('table').forEach((table) => {
    const meta = findPrecedingTableColsMeta(table);
    applyWidthsToTableElement(table, meta?.widths ?? null, meta?.totalWidthPx ?? null);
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
export function persistTableColsToDom(
  table: HTMLTableElement,
  widths: number[] | null,
  totalWidthPx?: number | null
): void {
  const existing = findPrecedingTableColsMeta(table);

  if (!widths || widths.length !== getTableColumnCount(table)) {
    applyWidthsToTableElement(table, null);
    if (existing?.metaNode?.parentNode) {
      existing.metaNode.parentNode.removeChild(existing.metaNode);
    }
    return;
  }

  const normalized = normalizeColumnPercentages(widths);
  const commentText = formatTableColsComment(normalized, totalWidthPx);
  applyWidthsToTableElement(table, normalized, totalWidthPx);

  if (existing?.metaNode) {
    if (existing.metaNode.nodeType === Node.COMMENT_NODE) {
      existing.metaNode.textContent = ` ${commentText.slice(4, -3).trim()} `;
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
