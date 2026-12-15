/**
 * @file src/__tests__/linkUtils.test.ts
 * @description 内部锚点归一化、HTML 锚点标签定位与中文标点章节跳转单元测试
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import { normalizeAnchorText, stripMarkdownInlineSyntax } from '../utils/linkUtils';

describe('linkUtils anchor normalization', () => {
  it('strips Chinese punctuation (顿号、全角括号、破折号) and Vditor markers cleanly', () => {
    expect(normalizeAnchorText('1、全局公共组件（src/components）')).toBe('1全局公共组件srccomponents');
    expect(normalizeAnchorText('#1-全局公共组件-srccomponents')).toBe('1全局公共组件srccomponents');
    expect(normalizeAnchorText('一、分类与模块总览索引（共 35 个模块域）')).toBe('一分类与模块总览索引共35个模块域');
    expect(normalizeAnchorText('\u200B模块 — 【系统管理】')).toBe('模块系统管理');
  });

  it('strips inline markdown syntax for clean outline display and heading comparison', () => {
    expect(stripMarkdownInlineSyntax('1.1 API 开放平台 (`apiPark.ts`) (16 条)')).toBe('1.1 API 开放平台 (apiPark.ts) (16 条)');
    expect(stripMarkdownInlineSyntax('2.1 `components` 下的**非路由**\\_文件')).toBe('2.1 components 下的非路由_文件');
    expect(stripMarkdownInlineSyntax('[查看章节](#sec-1)')).toBe('查看章节');
  });
});
