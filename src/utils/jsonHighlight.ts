/**
 * @file src/utils/jsonHighlight.ts
 * @description 提供零依赖的 JSON 自动美化、压缩、语法错误行列定位与单行词法语法高亮 Tokenizer
 * @module JSON 解析与高亮模块
 */

export const MAX_AUTO_FORMAT_CHARS = 5 * 1024 * 1024;

export interface JsonFormatResult {
  isValid: boolean;
  formatted: string;
  wasFormatted: boolean;
  skippedAutoFormat?: boolean;
  errorMessage?: string;
  errorLine?: number;
  errorColumn?: number;
}

export interface JsonMinifyResult {
  isValid: boolean;
  minified: string;
  errorMessage?: string;
  errorLine?: number;
  errorColumn?: number;
}

export type JsonTokenType =
  | 'key'
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'bracket'
  | 'punctuation'
  | 'whitespace'
  | 'plain';

export interface JsonToken {
  type: JsonTokenType;
  text: string;
  /** 括号对或键名所处的嵌套层级（用于彩虹括号与逐层按键着色） */
  depth?: number;
}

/**
 * 从字符偏移量（0-based）计算 1-based 行号与列号
 */
function offsetToLineColumn(source: string, pos: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(pos, source.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (source.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

/**
 * 当运行环境（如新版 V8）的 JSON.parse 异常消息不包含行列或字符位置时，
 * 使用轻量递归下降扫描精准定位首个 JSON 语法错误所在的 0-based 字符偏移量
 */
function findFirstJsonSyntaxErrorOffset(source: string): number {
  const len = source.length;
  let i = 0;

  const skipWs = () => {
    while (i < len) {
      const c = source.charCodeAt(i);
      if (c === 32 || c === 9 || c === 10 || c === 13) {
        i++;
      } else {
        break;
      }
    }
  };

  const scanString = (): number | null => {
    i++; // 跳过起始 '"'
    while (i < len) {
      const ch = source.charCodeAt(i);
      if (ch === 34) {
        i++;
        return null;
      }
      if (ch === 92) {
        if (i + 1 >= len) return i;
        const esc = source.charCodeAt(i + 1);
        if (esc === 117) {
          // \uXXXX
          if (i + 5 >= len || !/^[0-9a-fA-F]{4}$/.test(source.slice(i + 2, i + 6))) {
            return i;
          }
          i += 6;
          continue;
        }
        // ", \, /, b, f, n, r, t
        if (![34, 92, 47, 98, 102, 110, 114, 116].includes(esc)) {
          return i + 1;
        }
        i += 2;
        continue;
      }
      if (ch < 32) return i;
      i++;
    }
    return len > 0 ? len - 1 : 0;
  };

  const scanValue = (): number | null => {
    skipWs();
    if (i >= len) return len > 0 ? len - 1 : 0;
    const ch = source[i];

    if (ch === '{') {
      i++;
      skipWs();
      if (i < len && source[i] === '}') {
        i++;
        return null;
      }
      while (true) {
        skipWs();
        if (i >= len || source[i] !== '"') return i < len ? i : len - 1;
        const keyErr = scanString();
        if (keyErr !== null) return keyErr;
        skipWs();
        if (i >= len || source[i] !== ':') return i < len ? i : len - 1;
        i++;
        const valErr = scanValue();
        if (valErr !== null) return valErr;
        skipWs();
        if (i >= len) return len - 1;
        if (source[i] === '}') {
          i++;
          return null;
        }
        if (source[i] !== ',') return i;
        i++;
      }
    }

    if (ch === '[') {
      i++;
      skipWs();
      if (i < len && source[i] === ']') {
        i++;
        return null;
      }
      while (true) {
        const valErr = scanValue();
        if (valErr !== null) return valErr;
        skipWs();
        if (i >= len) return len - 1;
        if (source[i] === ']') {
          i++;
          return null;
        }
        if (source[i] !== ',') return i;
        i++;
      }
    }

    if (ch === '"') return scanString();

    if (source.startsWith('true', i)) {
      i += 4;
      return null;
    }
    if (source.startsWith('false', i)) {
      i += 5;
      return null;
    }
    if (source.startsWith('null', i)) {
      i += 4;
      return null;
    }

    const numMatch = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(i));
    if (numMatch) {
      i += numMatch[0].length;
      return null;
    }

    return i;
  };

  const errOffset = scanValue();
  if (errOffset !== null) return errOffset;
  skipWs();
  if (i < len) return i;
  return len > 0 ? len - 1 : 0;
}

/**
 * 解析 JSON.parse 抛出的错误消息并尽量提取 1-based 行列位置
 */
function extractJsonErrorLocation(source: string, err: unknown): {
  errorMessage: string;
  errorLine?: number;
  errorColumn?: number;
} {
  const rawMessage = err instanceof Error ? err.message : String(err || 'JSON 语法无效');

  const lineColMatch = rawMessage.match(/line\s+(\d+)\s+column\s+(\d+)/i);
  if (lineColMatch) {
    return {
      errorMessage: rawMessage,
      errorLine: Number(lineColMatch[1]),
      errorColumn: Number(lineColMatch[2]),
    };
  }

  const posMatch = rawMessage.match(/at position\s+(\d+)/i);
  if (posMatch) {
    const pos = Number(posMatch[1]);
    if (Number.isFinite(pos)) {
      const loc = offsetToLineColumn(source, pos);
      return {
        errorMessage: rawMessage,
        errorLine: loc.line,
        errorColumn: loc.column,
      };
    }
  }

  const fallbackOffset = findFirstJsonSyntaxErrorOffset(source);
  const loc = offsetToLineColumn(source, fallbackOffset);
  return {
    errorMessage: rawMessage,
    errorLine: loc.line,
    errorColumn: loc.column,
  };
}

/**
 * 校验并格式化 JSON 字符串；若语法非法或超长，安全回退为原内容并附带行列错误信息
 */
export function parseAndFormatJson(
  raw: string,
  options?: { indent?: number; force?: boolean }
): JsonFormatResult {
  const indent = options?.indent ?? 2;
  const normalizedRaw = raw.replace(/\r\n/g, '\n');

  if (!raw.trim()) {
    return {
      isValid: false,
      formatted: raw,
      wasFormatted: false,
      errorMessage: 'JSON 内容为空',
      errorLine: 1,
      errorColumn: 1,
    };
  }

  if (!options?.force && raw.length > MAX_AUTO_FORMAT_CHARS) {
    return {
      isValid: true,
      formatted: raw,
      wasFormatted: false,
      skippedAutoFormat: true,
    };
  }

  try {
    const parsed = JSON.parse(raw);
    const formatted = JSON.stringify(parsed, null, indent);
    return {
      isValid: true,
      formatted,
      wasFormatted: formatted !== normalizedRaw,
    };
  } catch (err) {
    const loc = extractJsonErrorLocation(normalizedRaw, err);
    return {
      isValid: false,
      formatted: raw,
      wasFormatted: false,
      ...loc,
    };
  }
}

/**
 * 压缩 JSON 为紧凑单行格式
 */
export function minifyJson(raw: string): JsonMinifyResult {
  const normalizedRaw = raw.replace(/\r\n/g, '\n');
  try {
    const parsed = JSON.parse(raw);
    return {
      isValid: true,
      minified: JSON.stringify(parsed),
    };
  } catch (err) {
    const loc = extractJsonErrorLocation(normalizedRaw, err);
    return {
      isValid: false,
      minified: raw,
      ...loc,
    };
  }
}

const NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const OPEN_BRACKET_CHARS = new Set(['{', '[']);
const CLOSE_BRACKET_CHARS = new Set(['}', ']']);
const PUNCTUATION_CHARS = new Set([':', ',']);

function isIdentBoundary(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[A-Za-z0-9_$]/.test(ch);
}

/**
 * 将单行 JSON 文本切分为语法高亮 Token 数组，并返回行尾括号嵌套深度
 * （保证所有 Token 文本拼接严格等于原行）
 */
export function tokenizeJsonLineWithDepth(
  line: string,
  initialDepth = 0
): { tokens: JsonToken[]; endDepth: number } {
  if (!line) return { tokens: [], endDepth: initialDepth };

  const tokens: JsonToken[] = [];
  const len = line.length;
  let i = 0;
  let depth = initialDepth;

  const pushToken = (type: JsonTokenType, text: string, tokenDepth?: number) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (
      prev &&
      prev.type === type &&
      prev.depth === tokenDepth &&
      type !== 'bracket'
    ) {
      prev.text += text;
    } else if (tokenDepth !== undefined) {
      tokens.push({ type, text, depth: tokenDepth });
    } else {
      tokens.push({ type, text });
    }
  };

  while (i < len) {
    const ch = line[i];

    // 1. 空白字符
    if (ch === ' ' || ch === '\t') {
      let j = i + 1;
      while (j < len && (line[j] === ' ' || line[j] === '\t')) j++;
      pushToken('whitespace', line.slice(i, j));
      i = j;
      continue;
    }

    // 2. 双引号字符串 / 对象键名（通过后向跳过空白是否紧跟 ':' 区分）
    if (ch === '"') {
      let j = i + 1;
      while (j < len) {
        const cur = line[j];
        if (cur === '\\') {
          j += j + 1 < len ? 2 : 1;
          continue;
        }
        if (cur === '"') {
          j++;
          break;
        }
        j++;
      }

      let lookahead = j;
      while (lookahead < len && (line[lookahead] === ' ' || line[lookahead] === '\t')) {
        lookahead++;
      }
      const isKey = lookahead < len && line[lookahead] === ':';
      pushToken(isKey ? 'key' : 'string', line.slice(i, j), isKey ? depth : undefined);
      i = j;
      continue;
    }

    // 3. 开闭括号（按嵌套深度配对着色）
    if (OPEN_BRACKET_CHARS.has(ch)) {
      pushToken('bracket', ch, depth);
      depth++;
      i++;
      continue;
    }
    if (CLOSE_BRACKET_CHARS.has(ch)) {
      depth = Math.max(0, depth - 1);
      pushToken('bracket', ch, depth);
      i++;
      continue;
    }

    // 4. 分隔标点
    if (PUNCTUATION_CHARS.has(ch)) {
      pushToken('punctuation', ch);
      i++;
      continue;
    }

    // 5. 关键字 true / false / null
    const prevChar = i > 0 ? line[i - 1] : undefined;
    if (isIdentBoundary(prevChar)) {
      if (line.startsWith('true', i) && isIdentBoundary(line[i + 4])) {
        pushToken('boolean', 'true');
        i += 4;
        continue;
      }
      if (line.startsWith('false', i) && isIdentBoundary(line[i + 5])) {
        pushToken('boolean', 'false');
        i += 5;
        continue;
      }
      if (line.startsWith('null', i) && isIdentBoundary(line[i + 4])) {
        pushToken('null', 'null');
        i += 4;
        continue;
      }

      // 6. 数字字面量
      if (ch === '-' || (ch >= '0' && ch <= '9')) {
        const slice = line.slice(i);
        const match = NUMBER_RE.exec(slice);
        if (match && isIdentBoundary(line[i + match[0].length])) {
          pushToken('number', match[0]);
          i += match[0].length;
          continue;
        }
      }
    }

    // 7. 容错兜底：非标准字符或语法错误片段按普通文本保留
    pushToken('plain', ch);
    i++;
  }

  return { tokens, endDepth: depth };
}

/**
 * 单行 JSON 文本分词便捷封装
 */
export function tokenizeJsonLine(line: string, initialDepth = 0): JsonToken[] {
  return tokenizeJsonLineWithDepth(line, initialDepth).tokens;
}

/**
 * 批量对多行 JSON 文本进行跨行嵌套层级跟踪分词
 */
export function tokenizeJsonLines(lines: string[]): JsonToken[][] {
  const result: JsonToken[][] = new Array(lines.length);
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const { tokens, endDepth } = tokenizeJsonLineWithDepth(lines[i], depth);
    result[i] = tokens;
    depth = endDepth;
  }
  return result;
}
