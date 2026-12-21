/**
 * @file src/themes/liquid-glass/index.ts
 * @description 液态玻璃（Liquid Glass）显示风格独立模块封装：汇总样式表、运行期光学层组件及高可读离线导出调色板
 * @module 液态玻璃显示风格模块
 */
import './liquid-glass.css';
import type { ThemeStyleModule } from '../types';

export { LiquidGlassLayer } from './LiquidGlassLayer';
export { LiquidGlassControls } from './LiquidGlassControls';
export {
  LENS_PROFILES,
  buildDisplacementPixels,
  computeBevelRefraction,
  roundedRectSDF,
} from './refractionMap';

const LG_BODY_FONT =
  '"SF Pro Text", "Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
const LG_HEADING_FONT =
  '"SF Pro Display", "Segoe UI Variable Display", "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
const LG_MONO_FONT =
  '"SF Mono", "JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, "PingFang SC", "Microsoft YaHei", monospace';

export const liquidGlassThemeModule: ThemeStyleModule = {
  id: 'liquid-glass',
  name: '液态玻璃',
  description: '磨砂底景 · 悬停通透光影折射',
  swatches: {
    light: ['#eaf2fb', '#dcebff', '#007aff'],
    dark: ['#080d1a', '#162442', '#64d2ff'],
  },
  hljsStyle: {
    light: 'atom-one-light',
    dark: 'atom-one-dark',
  },
  // 导出（PDF / HTML / PNG）始终使用纯净高对比度不透明纸面，避免透明玻璃影响打印与阅读
  exportPalette: {
    light: {
      bgColor: '#f6f9fe',
      fgColor: '#0f172a',
      headingColor: '#020617',
      borderMuted: '#d6e2f2',
      linkColor: '#007aff',
      inlineCodeBg: '#ebf3ff',
      inlineCodeFg: '#0057b8',
      inlineCodeBorder: '1px solid #cce0ff',
      inlineCodeRadius: '6px',
      preBg: '#eef4fc',
      preBorder: '#d6e2f2',
      preRadius: '10px',
      quoteBg: '#f0f7ff',
      quoteFg: '#1e293b',
      quoteBorder: '#007aff',
      quoteBorderWidth: '3.5px',
      quoteRadius: '8px',
      quotePadding: '10px 16px',
      tableBorder: '#cbd8ea',
      cellBorder: '#dce6f3',
      thBg: '#eaf2fc',
      evenRowBg: '#f3f7fd',
      hrStyle: 'border-top: 1px solid #d6e2f2;',
      lineHeight: '1.76',
      pageMaxWidth: '880px',
      hljsStyle: 'atom-one-light',
      fontBody: LG_BODY_FONT,
      fontHeading: LG_HEADING_FONT,
      fontMono: LG_MONO_FONT,
      docFontSize: '16px',
    },
    dark: {
      bgColor: '#0b1220',
      fgColor: '#f1f5f9',
      headingColor: '#ffffff',
      borderMuted: '#22314f',
      linkColor: '#64d2ff',
      inlineCodeBg: '#132038',
      inlineCodeFg: '#9be4ff',
      inlineCodeBorder: '1px solid #264166',
      inlineCodeRadius: '6px',
      preBg: '#0f192c',
      preBorder: '#22314f',
      preRadius: '10px',
      quoteBg: '#101d34',
      quoteFg: '#e2e8f0',
      quoteBorder: '#64d2ff',
      quoteBorderWidth: '3.5px',
      quoteRadius: '8px',
      quotePadding: '10px 16px',
      tableBorder: '#2c3e61',
      cellBorder: '#1e2c47',
      thBg: '#131f36',
      evenRowBg: '#0f182a',
      hrStyle: 'border-top: 1px solid #22314f;',
      lineHeight: '1.76',
      pageMaxWidth: '880px',
      hljsStyle: 'atom-one-dark',
      fontBody: LG_BODY_FONT,
      fontHeading: LG_HEADING_FONT,
      fontMono: LG_MONO_FONT,
      docFontSize: '16px',
    },
  },
};
