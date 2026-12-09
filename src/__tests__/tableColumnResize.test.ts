/**
 * @file src/__tests__/tableColumnResize.test.ts
 * @description 表格列宽注释元数据解析、归一化及序列化工具单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import path from 'path';
import { createRequire } from 'module';
import {
  formatTableColsComment,
  normalizeColumnPercentages,
  parseTableColsComment,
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
});
