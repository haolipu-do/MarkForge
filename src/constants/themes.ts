/**
 * @file src/constants/themes.ts
 * @description 主题配置兼容导出入口，统一转发自 src/themes 模块化注册中心
 * @module 全局主题配置
 */
export type {
  BuiltinThemeStyleId,
  ExportThemePalette,
  ThemeMode,
  ThemeStyleId,
  ThemeStyleModule,
} from '../themes/types';

export type { ThemeStyleModule as ThemeStyleDefinition } from '../themes/types';

export {
  DEFAULT_THEME_STYLE,
  THEME_STORAGE_KEY,
  THEME_STYLES,
  THEME_STYLE_STORAGE_KEY,
  getExportPaletteForTheme,
  getHljsStyleForTheme,
  getThemeStyleModule,
  normalizeThemeStyle,
} from '../themes/registry';
