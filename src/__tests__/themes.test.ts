/**
 * @file src/__tests__/themes.test.ts
 * @description 独立显示风格模块注册中心、导出调色板解析与昼夜双模式高亮映射单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_STYLE,
  THEME_STYLES,
  getExportPaletteForTheme,
  getHljsStyleForTheme,
  getThemeStyleModule,
  normalizeThemeStyle,
} from '../themes/registry';

describe('modular theme styles registry', () => {
  it('registers independent style modules with light/dark swatches, hljs, and export palettes', () => {
    const ids = THEME_STYLES.map(s => s.id);
    expect(ids).toContain('default');
    expect(ids).toContain('github');

    THEME_STYLES.forEach((style) => {
      expect(style.swatches.light).toHaveLength(3);
      expect(style.swatches.dark).toHaveLength(3);
      expect(style.hljsStyle.light).toBeTruthy();
      expect(style.hljsStyle.dark).toBeTruthy();
      expect(style.exportPalette.light.bgColor).toBeTruthy();
      expect(style.exportPalette.dark.bgColor).toBeTruthy();
    });
  });

  it('normalizes unknown or invalid values back to default style', () => {
    expect(normalizeThemeStyle('github')).toBe('github');
    expect(normalizeThemeStyle('default')).toBe('default');
    expect(normalizeThemeStyle('unknown-theme')).toBe(DEFAULT_THEME_STYLE);
    expect(normalizeThemeStyle(null)).toBe(DEFAULT_THEME_STYLE);
    expect(normalizeThemeStyle(undefined)).toBe(DEFAULT_THEME_STYLE);
  });

  it('resolves separate highlight.js styles and export palettes for light and dark modes per module', () => {
    expect(getHljsStyleForTheme('light', 'default')).toBe('github');
    expect(getHljsStyleForTheme('dark', 'default')).toBe('atom-one-dark');
    expect(getHljsStyleForTheme('light', 'github')).toBe('github');
    expect(getHljsStyleForTheme('dark', 'github')).toBe('github-dark');

    expect(getThemeStyleModule('github').id).toBe('github');
    expect(getThemeStyleModule('non-existent').id).toBe('default');
    expect(getExportPaletteForTheme('dark', 'github').bgColor).toBe('#0d1117');
    expect(getExportPaletteForTheme('light', 'github').linkColor).toBe('#0969da');
  });
});
