/**
 * @file src/__tests__/themes.test.ts
 * @description 独立显示风格模块注册中心、字体配置、导出调色板与昼夜双模式高亮映射单元测试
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
  it('registers default, github, newsprint, nord, and liquid-glass style modules with distinct fonts and palettes', () => {
    const ids = THEME_STYLES.map(s => s.id);
    expect(ids).toEqual(['default', 'github', 'newsprint', 'nord', 'liquid-glass']);

    THEME_STYLES.forEach((style) => {
      expect(style.swatches.light).toHaveLength(3);
      expect(style.swatches.dark).toHaveLength(3);
      expect(style.hljsStyle.light).toBeTruthy();
      expect(style.hljsStyle.dark).toBeTruthy();
      expect(style.exportPalette.light.bgColor).toBeTruthy();
      expect(style.exportPalette.dark.bgColor).toBeTruthy();
      expect(style.exportPalette.light.fontBody).toBeTruthy();
      expect(style.exportPalette.light.fontHeading).toBeTruthy();
      expect(style.exportPalette.light.fontMono).toBeTruthy();
    });

    // Newsprint uses serif body font distinct from GitHub sans-serif
    expect(getExportPaletteForTheme('light', 'newsprint').fontBody).toContain('serif');
    expect(getExportPaletteForTheme('light', 'github').fontBody).toContain('sans-serif');
  });

  it('normalizes unknown or invalid values back to default style', () => {
    expect(normalizeThemeStyle('github')).toBe('github');
    expect(normalizeThemeStyle('newsprint')).toBe('newsprint');
    expect(normalizeThemeStyle('nord')).toBe('nord');
    expect(normalizeThemeStyle('liquid-glass')).toBe('liquid-glass');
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
    expect(getHljsStyleForTheme('light', 'newsprint')).toBe('atom-one-light');
    expect(getHljsStyleForTheme('dark', 'newsprint')).toBe('atom-one-dark');
    expect(getHljsStyleForTheme('light', 'nord')).toBe('atom-one-light');
    expect(getHljsStyleForTheme('dark', 'nord')).toBe('nord');
    expect(getHljsStyleForTheme('light', 'liquid-glass')).toBe('atom-one-light');
    expect(getHljsStyleForTheme('dark', 'liquid-glass')).toBe('atom-one-dark');

    expect(getThemeStyleModule('newsprint').id).toBe('newsprint');
    expect(getThemeStyleModule('liquid-glass').id).toBe('liquid-glass');
    expect(getThemeStyleModule('non-existent').id).toBe('default');
    expect(getExportPaletteForTheme('dark', 'github').bgColor).toBe('#0d1117');
    expect(getExportPaletteForTheme('light', 'newsprint').bgColor).toBe('#f4ecd8');
    expect(getExportPaletteForTheme('dark', 'nord').bgColor).toBe('#2e3440');
    expect(getExportPaletteForTheme('dark', 'liquid-glass').bgColor).toBe('#0b1220');
  });
});
