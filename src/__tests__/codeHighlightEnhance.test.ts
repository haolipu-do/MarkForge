/**
 * @file src/__tests__/codeHighlightEnhance.test.ts
 * @description 代码块高亮增强工具单元测试，验证 TS 语义补充、彩虹括号与实体安全性
 * @module 自动化测试套件
 */
import { describe, expect, it } from 'vitest';
import { enhanceCodeHighlightHtml } from '../utils/codeHighlightEnhance';

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, '');
}

describe('enhanceCodeHighlightHtml', () => {
  it('enriches TypeScript tokens while preserving exact text characters', () => {
    const hljsOutput =
      '<span class="hljs-keyword">const</span> visibleOptions = <span class="hljs-title function_">computed</span>(<span class="hljs-function">() =&gt;</span>\n' +
      '  (props.<span class="hljs-property">organize_type</span> || []).<span class="hljs-title function_">filter</span>(<span class="hljs-function">(<span class="hljs-params">item: any</span>) =&gt;</span> item.<span class="hljs-property">value</span> !== <span class="hljs-string">&#x27;0&#x27;</span>),\n' +
      ')';

    const enhanced = enhanceCodeHighlightHtml(hljsOutput, 'ts');

    expect(stripTags(enhanced)).toBe(stripTags(hljsOutput));
    expect(enhanced).toContain('<span class="mf-code-op">=</span>');
    expect(enhanced).toContain('<span class="mf-code-op">=&gt;</span>');
    expect(enhanced).toContain('<span class="mf-code-op">!==</span>');
    expect(enhanced).toContain('<span class="mf-code-receiver">props</span>');
    expect(enhanced).toContain('<span class="mf-code-receiver">item</span>');
    expect(enhanced).toContain('<span class="hljs-built_in">any</span>');
    expect(enhanced).toContain('<span class="mf-code-bracket-0">(</span>');
    expect(enhanced).toContain('<span class="mf-code-bracket-1">(</span>');
    // 字符串内部不应被误拆或着色
    expect(enhanced).toContain('<span class="hljs-string">&#x27;0&#x27;</span>');
  });

  it('does not corrupt comments or XML tags inside vue snippets', () => {
    const vueHtml =
      '<span class="hljs-tag">&lt;<span class="hljs-name">template</span> #<span class="hljs-attr">default</span>=<span class="hljs-string">&quot;scope&quot;</span>&gt;</span>' +
      '<span class="hljs-comment">// props.foo (a)</span>';

    const enhanced = enhanceCodeHighlightHtml(vueHtml, 'vue');

    expect(stripTags(enhanced)).toBe(stripTags(vueHtml));
    expect(enhanced).toContain('<span class="hljs-comment">// props.foo (a)</span>');
    expect(enhanced).not.toContain('mf-code-receiver');
  });
});
