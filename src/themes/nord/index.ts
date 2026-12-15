/**
 * @file src/themes/nord/index.ts
 * @description Nord 极地护眼显示风格独立模块封装（Snow Storm 亮色 & Polar Night 暗色双模式）
 * @module Nord 显示风格模块
 */
import './nord.css';
import type { ThemeStyleModule } from '../types';

const NORD_BODY_FONT =
  '"Segoe UI", "Trebuchet MS", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const NORD_HEADING_FONT =
  '"Segoe UI Semibold", "Segoe UI", "Trebuchet MS", "PingFang SC", "Microsoft YaHei", sans-serif';
const NORD_MONO_FONT =
  '"JetBrains Mono", "Cascadia Mono", "Fira Code", Consolas, "PingFang SC", "Microsoft YaHei", monospace';

export const nordThemeModule: ThemeStyleModule = {
  id: 'nord',
  name: 'Nord',
  description: '极地冰蓝 · 低眩光柔光护眼风',
  swatches: {
    light: ['#f2f4f8', '#e5e9f0', '#5e81ac'],
    dark: ['#2e3440', '#3b4252', '#88c0d0'],
  },
  hljsStyle: {
    light: 'atom-one-light',
    dark: 'nord',
  },
  exportPalette: {
    light: {
      bgColor: '#f2f4f8',
      fgColor: '#2e3440',
      headingColor: '#242933',
      borderMuted: '#d8dee9',
      linkColor: '#5e81ac',
      inlineCodeBg: '#e5e9f0',
      inlineCodeFg: '#4c566a',
      inlineCodeBorder: '1px solid #d8dee9',
      inlineCodeRadius: '5px',
      preBg: '#e5e9f0',
      preBorder: '#d8dee9',
      preRadius: '8px',
      quoteBg: 'rgba(94, 129, 172, 0.08)',
      quoteFg: '#3b4252',
      quoteBorder: '#5e81ac',
      quoteBorderWidth: '4px',
      quoteRadius: '0 8px 8px 0',
      quotePadding: '10px 16px',
      tableBorder: '#cbd3e1',
      cellBorder: '#d8dee9',
      thBg: '#e5e9f0',
      evenRowBg: '#eceff4',
      hrStyle: 'border-top: 1px solid #d8dee9;',
      lineHeight: '1.72',
      pageMaxWidth: '880px',
      hljsStyle: 'atom-one-light',
      fontBody: NORD_BODY_FONT,
      fontHeading: NORD_HEADING_FONT,
      fontMono: NORD_MONO_FONT,
      docFontSize: '15.5px',
    },
    dark: {
      bgColor: '#2e3440',
      fgColor: '#e5e9f0',
      headingColor: '#eceff4',
      borderMuted: '#434c5e',
      linkColor: '#88c0d0',
      inlineCodeBg: '#3b4252',
      inlineCodeFg: '#88c0d0',
      inlineCodeBorder: '1px solid #4c566a',
      inlineCodeRadius: '5px',
      preBg: '#3b4252',
      preBorder: '#434c5e',
      preRadius: '8px',
      quoteBg: 'rgba(136, 192, 208, 0.08)',
      quoteFg: '#d8dee9',
      quoteBorder: '#88c0d0',
      quoteBorderWidth: '4px',
      quoteRadius: '0 8px 8px 0',
      quotePadding: '10px 16px',
      tableBorder: '#4c566a',
      cellBorder: '#434c5e',
      thBg: '#3b4252',
      evenRowBg: '#353c4a',
      hrStyle: 'border-top: 1px solid #434c5e;',
      lineHeight: '1.72',
      pageMaxWidth: '880px',
      hljsStyle: 'nord',
      fontBody: NORD_BODY_FONT,
      fontHeading: NORD_HEADING_FONT,
      fontMono: NORD_MONO_FONT,
      docFontSize: '15.5px',
    },
  },
};
