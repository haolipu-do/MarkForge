/**
 * @file src/themes/newsprint/index.ts
 * @description Newsprint 报刊书卷显示风格独立模块封装（泛黄旧纸亮色 & 暖炭琥珀暗色双模式）
 * @module Newsprint 显示风格模块
 */
import './newsprint.css';
import type { ThemeStyleModule } from '../types';

const NEWSPRINT_BODY_FONT =
  '"Georgia", "Cambria", "Times New Roman", "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';
const NEWSPRINT_HEADING_FONT =
  '"Georgia", "Palatino Linotype", "Book Antiqua", "Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';
const NEWSPRINT_MONO_FONT =
  '"Consolas", "Liberation Mono", "Courier New", "PingFang SC", "Microsoft YaHei", monospace';

export const newsprintThemeModule: ThemeStyleModule = {
  id: 'newsprint',
  name: 'Newsprint',
  description: '衬线书卷 · 泛黄旧纸长文阅读风',
  swatches: {
    light: ['#f4ecd8', '#eae0c6', '#9e4718'],
    dark: ['#1b1815', '#221e1a', '#e08e45'],
  },
  hljsStyle: {
    light: 'atom-one-light',
    dark: 'atom-one-dark',
  },
  exportPalette: {
    light: {
      bgColor: '#f4ecd8',
      fgColor: '#33291f',
      headingColor: '#231c15',
      borderMuted: '#cbb998',
      linkColor: '#9e4718',
      inlineCodeBg: '#e7dcc2',
      inlineCodeFg: '#873810',
      inlineCodeBorder: '1px solid #d1c0a0',
      inlineCodeRadius: '2px',
      preBg: '#eae0c6',
      preBorder: '#cdbc9c',
      preRadius: '2px',
      quoteBg: 'rgba(158, 71, 24, 0.045)',
      quoteFg: '#5a4d40',
      quoteBorder: '#9e4718',
      quoteBorderWidth: '3px',
      quoteRadius: '0 2px 2px 0',
      quotePadding: '6px 16px',
      tableBorder: '#c7b697',
      cellBorder: '#d5c6a8',
      thBg: '#e3d6b8',
      evenRowBg: '#ece2ca',
      hrStyle: 'border-top: 1px solid #b4a17f;',
      lineHeight: '1.82',
      pageMaxWidth: '780px',
      hljsStyle: 'atom-one-light',
      fontBody: NEWSPRINT_BODY_FONT,
      fontHeading: NEWSPRINT_HEADING_FONT,
      fontMono: NEWSPRINT_MONO_FONT,
      docFontSize: '16.5px',
    },
    dark: {
      bgColor: '#1b1815',
      fgColor: '#e8e0d5',
      headingColor: '#faf5ee',
      borderMuted: '#3b332b',
      linkColor: '#e08e45',
      inlineCodeBg: '#2a241e',
      inlineCodeFg: '#f0b175',
      inlineCodeBorder: '1px solid #443b32',
      inlineCodeRadius: '2px',
      preBg: '#221e1a',
      preBorder: '#3b332b',
      preRadius: '2px',
      quoteBg: 'rgba(224, 142, 69, 0.05)',
      quoteFg: '#b8ada0',
      quoteBorder: '#e08e45',
      quoteBorderWidth: '3px',
      quoteRadius: '0 2px 2px 0',
      quotePadding: '6px 16px',
      tableBorder: '#443b32',
      cellBorder: '#362f28',
      thBg: '#28231e',
      evenRowBg: '#211d19',
      hrStyle: 'border-top: 1px solid #443b32;',
      lineHeight: '1.82',
      pageMaxWidth: '780px',
      hljsStyle: 'atom-one-dark',
      fontBody: NEWSPRINT_BODY_FONT,
      fontHeading: NEWSPRINT_HEADING_FONT,
      fontMono: NEWSPRINT_MONO_FONT,
      docFontSize: '16.5px',
    },
  },
};
