/**
 * @file src/__tests__/tableColumnResize.test.ts
 * @description 表格列宽注释元数据解析、归一化及序列化工具单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import path from 'path';
import { createRequire } from 'module';
import {
  computeTableHorizontalScrollMetrics,
  formatTableColsComment,
  normalizeColumnPercentages,
  parseTableColsComment,
  parseTableColsMeta,
} from '../utils/tableColumnResize';

describe('tableColumnResize helpers', () => {
  it('parses valid mf-cols metadata comments and normalizes percentages to 100%', () => {
    const cols = parseTableColsComment('<!-- mf-cols: 15%, 55%, 30% -->');
    expect(cols).toEqual([15, 55, 30]);

    const rounded = parseTableColsComment('<!--mf-cols:20,60,20-->');
    expect(rounded).toEqual([20, 60, 20]);
  });

  it('rejects malformed or single-column comments', () => {
    expect(parseTableColsComment('<!-- ordinary comment -->')).toBeNull();
    expect(parseTableColsComment('<!-- mf-cols: 100% -->')).toBeNull();
    expect(parseTableColsComment('<!-- mf-cols: 0, 50 -->')).toBeNull();
  });

  it('normalizes arbitrary weights and formats canonical comment strings', () => {
    const pcts = normalizeColumnPercentages([120, 480, 200]);
    const sum = pcts.reduce((a, b) => a + b, 0);
    expect(Math.round(sum * 10) / 10).toBe(100);
    expect(formatTableColsComment([15, 55, 30])).toBe('<!-- mf-cols: 15%,55%,30% -->');

    // 7 列以上宽表允许窄列保持在 2.5%~4%，避免按下起手时窄列被强制撑宽造成分界线跳动
    const sevenCols = normalizeColumnPercentages([120, 180, 140, 140, 140, 35, 245]);
    expect(sevenCols[5]).toBeLessThan(4);
    expect(sevenCols[5]).toBeGreaterThanOrEqual(2.5);
    expect(Math.round(sevenCols.reduce((a, b) => a + b, 0) * 10) / 10).toBe(100);
  });

  it('preserves table Markdown across Vditor WYSIWYG/IR to source mode roundtrip without colgroup', () => {
    const require = createRequire(import.meta.url);
    (globalThis as any).window = globalThis;
    require(path.resolve('node_modules/vditor/dist/js/lute/lute.min.js'));
    const lute = (globalThis as any).Lute.New();

    const tableHtmlWithHeaderWidths =
      '<table data-block="0" data-mf-cols="25%,50%,25%" style="table-layout: fixed;"><thead><tr>' +
      '<th style="width: 25%;">列一</th><th style="width: 50%;">列二</th><th style="width: 25%;">列三</th>' +
      '</tr></thead><tbody><tr><td>A</td><td>B</td><td>C</td></tr></tbody></table>';

    lute.SetVditorWYSIWYG(true);
    const mdFromWysiwyg = lute.VditorDOM2Md(tableHtmlWithHeaderWidths);
    expect(mdFromWysiwyg).toMatch(/\|\s*列一\s*\|\s*列二\s*\|\s*列三\s*\|/);
    expect(mdFromWysiwyg).toMatch(/\|\s*A\s*\|\s*B\s*\|\s*C\s*\|/);

    lute.SetVditorWYSIWYG(false);
    lute.SetVditorIR(true);
    const mdFromIr = lute.VditorIRDOM2Md(tableHtmlWithHeaderWidths);
    expect(mdFromIr).toMatch(/\|\s*列一\s*\|\s*列二\s*\|\s*列三\s*\|/);
    expect(mdFromIr).toMatch(/\|\s*A\s*\|\s*B\s*\|\s*C\s*\|/);
  });

  it('computes bounded horizontal scroll metrics for wide tables and shrinks cleanly for fitting tables', () => {
    const fitting = computeTableHorizontalScrollMetrics(800, 960, 50);
    expect(fitting.maxScrollX).toBe(0);
    expect(fitting.scrollX).toBe(0);

    const wide = computeTableHorizontalScrollMetrics(1800, 900, 450);
    expect(wide.maxScrollX).toBe(900);
    expect(wide.scrollX).toBe(450);
    expect(wide.thumbWidthPx).toBe(450);
    expect(wide.thumbLeftPx).toBe(225);

    const clamped = computeTableHorizontalScrollMetrics(1800, 900, 9999);
    expect(clamped.scrollX).toBe(900);
    expect(clamped.thumbLeftPx).toBe(450);
  });

  it('parses and formats optional wide table pixel width metadata cleanly', () => {
    expect(formatTableColsComment([20, 50, 30], 1880)).toBe('<!-- mf-cols: 20%,50%,30%;w=1880 -->');
    expect(parseTableColsComment('<!-- mf-cols: 20%,50%,30%;w=1880 -->')).toEqual([20, 50, 30]);
    expect(parseTableColsMeta('<!-- mf-cols: 20%,50%,30%;w=1880 -->')).toEqual({
      widths: [20, 50, 30],
      totalWidthPx: 1880,
    });
    expect(parseTableColsMeta('<!-- mf-cols: 20%,50%,30% -->')).toEqual({
      widths: [20, 50, 30],
      totalWidthPx: null,
    });
  });
});
