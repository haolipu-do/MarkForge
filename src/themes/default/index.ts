/**
 * @file src/themes/default/index.ts
 * @description MarkForge 默认显示风格独立模块封装（高对比天空蓝亮/暗双模式）
 * @module 默认显示风格模块
 */
import './default.css';
import type { ThemeStyleModule } from '../types';

const DEFAULT_BODY_FONT =
  '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const DEFAULT_MONO_FONT =
  'ui-monospace, "Cascadia Code", "Fira Code", "JetBrains Mono", Consolas, "PingFang SC", "Microsoft YaHei", monospace';

export const defaultThemeModule: ThemeStyleModule = {
  id: 'default',
  name: '默认风格',
  description: '现代无衬线 · 高对比天空蓝创作风',
  swatches: {
    light: ['#ffffff', '#f4f4f6', '#0284c7'],
    dark: ['#18181b', '#121214', '#38bdf8'],
  },
  hljsStyle: {
    light: 'github',
    dark: 'atom-one-dark',
  },
  exportPalette: {
    light: {
      bgColor: '#ffffff',
      fgColor: '#1e293b',
      headingColor: '#0f172a',
      borderMuted: '#e2e8f0',
      linkColor: '#0284c7',
      inlineCodeBg: '#f1f5f9',
      inlineCodeFg: '#0284c7',
      inlineCodeBorder: '1px solid #e2e8f0',
      inlineCodeRadius: '4px',
      preBg: '#f8fafc',
      preBorder: '#e2e8f0',
      preRadius: '8px',
      quoteBg: '#f0f9ff',
      quoteFg: '#1e293b',
      quoteBorder: '#0284c7',
      quoteBorderWidth: '4px',
      quoteRadius: '0 6px 6px 0',
      quotePadding: '10px 16px',
      tableBorder: '#cbd5e1',
      cellBorder: '#e2e8f0',
      thBg: '#f8fafc',
      evenRowBg: '#f8fafc',
      hrStyle: 'border-top: 1px solid #e2e8f0;',
      lineHeight: '1.75',
      pageMaxWidth: '880px',
      hljsStyle: 'github',
      fontBody: DEFAULT_BODY_FONT,
      fontHeading: DEFAULT_BODY_FONT,
      fontMono: DEFAULT_MONO_FONT,
      docFontSize: '16px',
    },
    dark: {
      bgColor: '#18181b',
      fgColor: '#f4f4f5',
      headingColor: '#ffffff',
      borderMuted: '#2e2e33',
      linkColor: '#38bdf8',
      inlineCodeBg: '#27273a',
      inlineCodeFg: '#f472b6',
      inlineCodeBorder: '1px solid #3f3f46',
      inlineCodeRadius: '4px',
      preBg: '#202127',
      preBorder: '#3f3f46',
      preRadius: '8px',
      quoteBg: 'rgba(56, 189, 248, 0.08)',
      quoteFg: '#e4e4e7',
      quoteBorder: '#38bdf8',
      quoteBorderWidth: '4px',
      quoteRadius: '0 6px 6px 0',
      quotePadding: '10px 16px',
      tableBorder: '#3f3f46',
      cellBorder: '#2e2e33',
      thBg: '#24242c',
      evenRowBg: '#16161b',
      hrStyle: 'border-top: 1px solid #3f3f46;',
      lineHeight: '1.75',
      pageMaxWidth: '880px',
      hljsStyle: 'atom-one-dark',
      fontBody: DEFAULT_BODY_FONT,
      fontHeading: DEFAULT_BODY_FONT,
      fontMono: DEFAULT_MONO_FONT,
      docFontSize: '16px',
    },
  },
};
