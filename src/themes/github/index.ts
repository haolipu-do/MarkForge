/**
 * @file src/themes/github/index.ts
 * @description GitHub Primer 显示风格独立模块封装（GitHub Light & GitHub Dark 双模式）
 * @module GitHub 显示风格模块
 */
import './github.css';
import type { ThemeStyleModule } from '../types';

const GITHUB_BODY_FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif';
const GITHUB_MONO_FONT =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", "PingFang SC", "Microsoft YaHei", monospace';

export const githubThemeModule: ThemeStyleModule = {
  id: 'github',
  name: 'GitHub',
  description: 'Primer 无衬线 · 居中技术文档风',
  swatches: {
    light: ['#ffffff', '#f6f8fa', '#0969da'],
    dark: ['#0d1117', '#161b22', '#4493f8'],
  },
  hljsStyle: {
    light: 'github',
    dark: 'github-dark',
  },
  exportPalette: {
    light: {
      bgColor: '#ffffff',
      fgColor: '#1f2328',
      headingColor: '#1f2328',
      borderMuted: 'rgba(209, 217, 224, 0.7)',
      linkColor: '#0969da',
      inlineCodeBg: 'rgba(175, 184, 193, 0.2)',
      inlineCodeFg: '#1f2328',
      inlineCodeBorder: 'none',
      inlineCodeRadius: '6px',
      preBg: '#f6f8fa',
      preBorder: '#d0d7de',
      preRadius: '6px',
      quoteBg: 'transparent',
      quoteFg: '#59636e',
      quoteBorder: '#d0d7de',
      quoteBorderWidth: '0.25em',
      quoteRadius: '0',
      quotePadding: '0 1em',
      tableBorder: '#d0d7de',
      cellBorder: '#d0d7de',
      thBg: '#ffffff',
      evenRowBg: '#f6f8fa',
      hrStyle: 'height: 0.25em; background-color: #d1d9e0;',
      lineHeight: '1.6',
      pageMaxWidth: '920px',
      hljsStyle: 'github',
      fontBody: GITHUB_BODY_FONT,
      fontHeading: GITHUB_BODY_FONT,
      fontMono: GITHUB_MONO_FONT,
      docFontSize: '16px',
    },
    dark: {
      bgColor: '#0d1117',
      fgColor: '#e6edf3',
      headingColor: '#f0f6fc',
      borderMuted: 'rgba(61, 68, 77, 0.7)',
      linkColor: '#4493f8',
      inlineCodeBg: 'rgba(110, 118, 129, 0.4)',
      inlineCodeFg: '#e6edf3',
      inlineCodeBorder: 'none',
      inlineCodeRadius: '6px',
      preBg: '#161b22',
      preBorder: '#30363d',
      preRadius: '6px',
      quoteBg: 'transparent',
      quoteFg: '#9198a1',
      quoteBorder: '#3d444d',
      quoteBorderWidth: '0.25em',
      quoteRadius: '0',
      quotePadding: '0 1em',
      tableBorder: '#30363d',
      cellBorder: '#30363d',
      thBg: '#0d1117',
      evenRowBg: '#161b22',
      hrStyle: 'height: 0.25em; background-color: #3d444d;',
      lineHeight: '1.6',
      pageMaxWidth: '920px',
      hljsStyle: 'github-dark',
      fontBody: GITHUB_BODY_FONT,
      fontHeading: GITHUB_BODY_FONT,
      fontMono: GITHUB_MONO_FONT,
      docFontSize: '16px',
    },
  },
};
