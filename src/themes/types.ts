/**
 * @file src/themes/types.ts
 * @description 独立显示风格模块（Theme Style Module）标准契约与类型定义
 * @module 全局主题架构
 */

export type ThemeMode = 'light' | 'dark';

export type BuiltinThemeStyleId = 'default' | 'github' | 'newsprint' | 'nord' | 'liquid-glass';

/** 支持内建风格与后续扩展的任意风格 ID */
export type ThemeStyleId = BuiltinThemeStyleId | (string & {});

/**
 * 离屏导出（HTML / PDF / PNG）使用的风格化调色板与字体排版描述
 * 由各主题模块自行提供，避免 Electron 主进程硬编码具体主题判断
 */
export interface ExportThemePalette {
  bgColor: string;
  fgColor: string;
  headingColor: string;
  borderMuted: string;
  linkColor: string;
  inlineCodeBg: string;
  inlineCodeFg: string;
  inlineCodeBorder: string;
  inlineCodeRadius: string;
  preBg: string;
  preBorder: string;
  preRadius: string;
  quoteBg: string;
  quoteFg: string;
  quoteBorder: string;
  quoteBorderWidth: string;
  quoteRadius: string;
  quotePadding: string;
  tableBorder: string;
  cellBorder: string;
  thBg: string;
  evenRowBg: string;
  hrStyle: string;
  lineHeight: string;
  pageMaxWidth: string;
  hljsStyle: string;
  fontBody?: string;
  fontHeading?: string;
  fontMono?: string;
  docFontSize?: string;
}

/**
 * 单个独立显示风格模块的完整封装接口
 */
export interface ThemeStyleModule {
  id: ThemeStyleId;
  name: string;
  description: string;
  /** 主题选择器预览色板：[画布背景, 侧栏/代码块背景, 强调色] */
  swatches: {
    light: [string, string, string];
    dark: [string, string, string];
  };
  /** 对应 Vditor / highlight.js 离线配色名称 */
  hljsStyle: {
    light: string;
    dark: string;
  };
  /** 导出 HTML / PDF / 长图时使用的双模式调色板 */
  exportPalette: {
    light: ExportThemePalette;
    dark: ExportThemePalette;
  };
}
