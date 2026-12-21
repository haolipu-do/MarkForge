/**
 * @file src/themes/registry.ts
 * @description 主题风格注册中心：集中汇总所有独立风格模块并暴露统一查询、校验与导出调色板解析方法
 * @module 全局主题架构
 */
import { defaultThemeModule } from './default';
import { githubThemeModule } from './github';
import { newsprintThemeModule } from './newsprint';
import { nordThemeModule } from './nord';
import { liquidGlassThemeModule } from './liquid-glass';
import type { ExportThemePalette, ThemeMode, ThemeStyleId, ThemeStyleModule } from './types';

export const THEME_STORAGE_KEY = 'markforge-theme';
export const THEME_STYLE_STORAGE_KEY = 'markforge-theme-style';
export const DEFAULT_THEME_STYLE: ThemeStyleId = 'default';

/**
 * 所有已注册的显示风格模块（后续新增风格只需创建独立目录并在此处追加一行）
 */
export const THEME_STYLES: ThemeStyleModule[] = [
  defaultThemeModule,
  githubThemeModule,
  newsprintThemeModule,
  nordThemeModule,
  liquidGlassThemeModule,
];

const THEME_STYLE_MAP = new Map<string, ThemeStyleModule>(
  THEME_STYLES.map(mod => [mod.id, mod])
);

/**
 * 校验并规范化持久化的显示风格标识，未知或非法值自动回退至默认风格
 */
export function normalizeThemeStyle(value: unknown): ThemeStyleId {
  if (typeof value === 'string' && THEME_STYLE_MAP.has(value)) {
    return value as ThemeStyleId;
  }
  return DEFAULT_THEME_STYLE;
}

/**
 * 获取指定显示风格模块定义（未命中时回退至默认风格）
 */
export function getThemeStyleModule(style?: ThemeStyleId | string): ThemeStyleModule {
  if (style && THEME_STYLE_MAP.has(style)) {
    return THEME_STYLE_MAP.get(style)!;
  }
  return defaultThemeModule;
}

/**
 * 根据当前昼夜模式与显示风格返回离线 highlight.js 样式名
 */
export function getHljsStyleForTheme(theme: ThemeMode, style: ThemeStyleId): string {
  return getThemeStyleModule(style).hljsStyle[theme];
}

/**
 * 根据当前昼夜模式与显示风格返回离屏导出（HTML / PDF / PNG）调色板配置
 */
export function getExportPaletteForTheme(theme: ThemeMode, style: ThemeStyleId): ExportThemePalette {
  return getThemeStyleModule(style).exportPalette[theme];
}
