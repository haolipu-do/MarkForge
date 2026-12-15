/**
 * @file src/utils/codeHighlightEnhance.ts
 * @description 为 highlight.js 输出的代码高亮 HTML 补充前端/TS 语义着色（接收对象、运算符、TS 原始/泛型类型与彩虹括号），保持字符完全一致
 * @module 代码高亮增强工具
 */

const SKIP_ENHANCE_LANGS = new Set(['', 'text', 'plaintext', 'txt', 'markdown', 'md', 'diff']);

const SCRIPT_CODE_LANGS = new Set([
  'ts',
  'typescript',
  'tsx',
  'js',
  'javascript',
  'jsx',
  'react',
  'mts',
  'cts',
  'mjs',
  'cjs',
  'es6',
  'java',
  'go',
  'rust',
  'c',
  'cpp',
  'csharp',
  'cs',
  'php',
  'kotlin',
  'swift',
  'dart',
  'scala',
]);

const STYLE_OR_DATA_LANGS = new Set([
  'css',
  'scss',
  'sass',
  'less',
  'stylus',
  'wxss',
  'postcss',
  'pcss',
  'sss',
  'json',
  'jsonc',
  'json5',
  'tsconfig',
  'yaml',
  'yml',
]);

const TS_PRIMITIVES = new Set([
  'string',
  'number',
  'boolean',
  'any',
  'unknown',
  'never',
  'void',
  'object',
  'symbol',
  'bigint',
  'keyof',
  'typeof',
  'readonly',
  'infer',
]);

const CODE_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
const CODE_LANG_VARS = new Set(['this', 'super', 'window', 'document', 'globalThis', 'console', 'Math']);

function isScriptSpanActive(lang: string, spanClassStack: string[]): boolean {
  for (let i = spanClassStack.length - 1; i >= 0; i--) {
    const cls = spanClassStack[i];
    const m = cls.match(/\blanguage-([^\s]+)/);
    if (m && m[1]) {
      return SCRIPT_CODE_LANGS.has(m[1].toLowerCase());
    }
  }
  return SCRIPT_CODE_LANGS.has(lang);
}

function getTextSegmentKind(spanClassStack: string[]): 'skip' | 'params' | 'root' | 'other' {
  let inFunction = false;
  for (const cls of spanClassStack) {
    if (/\b(hljs-comment|hljs-string|hljs-regexp|hljs-quote|vditor-linenumber__rows)\b/.test(cls)) {
      return 'skip';
    }
    if (/\bhljs-params\b/.test(cls)) {
      return 'params';
    }
    if (/\bhljs-function\b/.test(cls)) {
      inFunction = true;
      continue;
    }
    if (/\bhljs-/.test(cls)) {
      return 'other';
    }
  }
  return inFunction ? 'root' : 'root';
}

const SCRIPT_CHUNK_REGEX =
  /(&(?:amp|lt|gt|quot);|&#\d+;|&#x[0-9a-fA-F]+;|=&gt;|===|!==|==|!=|&lt;=|&gt;=|&amp;&amp;|\|\||\?\?|\?\.|\.\.\.|[(){}[\]]|[+\-*/=?!:]|[A-Za-z_$][A-Za-z0-9_$]*)/g;

const BRACKET_ONLY_REGEX = /(&(?:amp|lt|gt|quot);|&#\d+;|&#x[0-9a-fA-F]+;|[(){}[\]])/g;

function enhanceTextChunk(
  text: string,
  kind: 'params' | 'root' | 'other',
  isScript: boolean,
  isStyleOrData: boolean,
  depthRef: { value: number }
): string {
  const regex =
    (isScript || isStyleOrData) && (kind === 'root' || kind === 'params')
      ? SCRIPT_CHUNK_REGEX
      : BRACKET_ONLY_REGEX;

  regex.lastIndex = 0;
  let out = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out += text.slice(lastIndex, match.index);
    }
    const token = match[0];
    lastIndex = regex.lastIndex;

    if (token === '(' || token === '{' || token === '[') {
      const idx = depthRef.value % 3;
      depthRef.value++;
      out += `<span class="mf-code-bracket-${idx}">${token}</span>`;
    } else if (token === ')' || token === '}' || token === ']') {
      depthRef.value = Math.max(0, depthRef.value - 1);
      const idx = depthRef.value % 3;
      out += `<span class="mf-code-bracket-${idx}">${token}</span>`;
    } else if (token === '=&gt;') {
      out += `<span class="mf-code-op">${token}</span>`;
    } else if (token.startsWith('&') && token.endsWith(';')) {
      if (token === '&lt;' || token === '&gt;') {
        out += isScript ? `<span class="mf-code-op">${token}</span>` : token;
      } else {
        out += token;
      }
    } else if (
      token === '===' ||
      token === '!==' ||
      token === '==' ||
      token === '!=' ||
      token === '&lt;=' ||
      token === '&gt;=' ||
      token === '&amp;&amp;' ||
      token === '||' ||
      token === '??' ||
      token === '?.' ||
      token === '...' ||
      token === '+' ||
      token === '-' ||
      token === '*' ||
      token === '/' ||
      token === '=' ||
      token === '?' ||
      token === '!' ||
      token === ':'
    ) {
      out += `<span class="mf-code-op">${token}</span>`;
    } else if (isScript && (kind === 'root' || kind === 'params')) {
      if (TS_PRIMITIVES.has(token)) {
        out += `<span class="hljs-built_in">${token}</span>`;
      } else if (CODE_LITERALS.has(token)) {
        out += `<span class="hljs-literal">${token}</span>`;
      } else if (CODE_LANG_VARS.has(token)) {
        out += `<span class="hljs-variable language_">${token}</span>`;
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(token) && token.length >= 2) {
        out += `<span class="hljs-type">${token}</span>`;
      } else {
        const nextChar = text[lastIndex];
        if (nextChar === '.' && /^[a-z_$][A-Za-z0-9_$]*$/.test(token)) {
          out += `<span class="mf-code-receiver">${token}</span>`;
        } else if (nextChar === '(' && /^[a-z_$][A-Za-z0-9_$]*$/.test(token)) {
          out += `<span class="hljs-title function_">${token}</span>`;
        } else {
          out += token;
        }
      }
    } else {
      out += token;
    }
  }

  if (lastIndex < text.length) {
    out += text.slice(lastIndex);
  }
  return out;
}

/**
 * 在保留 highlight.js 原始字符长度与换行的前提下，补充语义 token 与彩虹括号着色的 HTML 包装
 */
export function enhanceCodeHighlightHtml(highlightedHtml: string, rawLang: string): string {
  const lang = (rawLang || '').trim().toLowerCase();
  if (!highlightedHtml || SKIP_ENHANCE_LANGS.has(lang)) {
    return highlightedHtml;
  }

  const tagOrTextRegex = /(<\/?[a-zA-Z][^>]*>)|([^<]+)/g;
  const spanClassStack: string[] = [];
  const depthRef = { value: 0 };
  const isStyleOrData = STYLE_OR_DATA_LANGS.has(lang);

  let result = '';
  let match: RegExpExecArray | null;

  while ((match = tagOrTextRegex.exec(highlightedHtml)) !== null) {
    const tag = match[1];
    const text = match[2];

    if (tag) {
      if (tag.startsWith('</span')) {
        if (spanClassStack.length > 0) spanClassStack.pop();
      } else if (tag.startsWith('<span')) {
        const clsMatch = tag.match(/class="([^"]*)"/);
        spanClassStack.push(clsMatch ? clsMatch[1] : '');
      }
      result += tag;
      continue;
    }

    if (text) {
      const kind = getTextSegmentKind(spanClassStack);
      if (kind === 'skip') {
        result += text;
      } else {
        const isScript = isScriptSpanActive(lang, spanClassStack);
        result += enhanceTextChunk(text, kind, isScript, isStyleOrData, depthRef);
      }
    }
  }

  return result;
}
