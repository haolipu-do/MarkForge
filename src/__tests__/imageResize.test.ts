/**
 * @file src/__tests__/imageResize.test.ts
 * @description 图片 alt 尺寸元数据解析、格式化与重置工具单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import { formatAltWithSize, parseImageSizeFromAlt } from '../utils/imageResize';

describe('imageResize helpers', () => {
  it('parses pixel and percentage width suffixes from alt text', () => {
    expect(parseImageSizeFromAlt('架构图|420')).toEqual({ cleanAlt: '架构图', size: '420px' });
    expect(parseImageSizeFromAlt('photo|50%')).toEqual({ cleanAlt: 'photo', size: '50%' });
    expect(parseImageSizeFromAlt('|360px')).toEqual({ cleanAlt: '', size: '360px' });
    expect(parseImageSizeFromAlt('普通图片')).toEqual({ cleanAlt: '普通图片', size: null });
  });

  it('formats and resets alt size suffix cleanly without duplication', () => {
    expect(formatAltWithSize('截图|300', '480px')).toBe('截图|480');
    expect(formatAltWithSize('截图|480', '50%')).toBe('截图|50%');
    expect(formatAltWithSize('截图|50%', null)).toBe('截图');
    expect(formatAltWithSize('小图', '12px')).toBe('小图|40');
  });
});
