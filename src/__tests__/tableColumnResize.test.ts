/**
 * @file src/__tests__/tableColumnResize.test.ts
 * @description 表格列宽注释元数据解析、归一化及序列化工具单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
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
});
