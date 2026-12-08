/**
 * @file electron/ipc/argvPath.ts
 * @description 从系统启动或二次唤醒命令行参数中提取待打开的本地文件路径（兼容带空格未加引号的异常参数切分）
 * @module Electron 主进程核心
 */
import path from 'path';
import fs from 'fs';

/**
 * 从已剥离可执行程序入口后的命令行参数列表中解析真实存在的本地文件路径。
 * 优先匹配单参数路径；若外部调用方未正确转义引号导致含空格路径被空格拆分为多段，自动回退拼接连续参数进行存在性校验。
 */
export function resolveFilePathFromArgs(
  rawArgs: string[],
  checkFileExists: (targetPath: string) => boolean = candidate => {
    try {
      return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
    } catch {
      return false;
    }
  }
): string | null {
  const nonFlagArgs = rawArgs
    .map(arg => arg.replace(/^["']|["']$/g, '').trim())
    .filter(arg => arg.length > 0 && !arg.startsWith('-'));

  // 1. 标准单参数精确匹配（Windows 注册表正确配置 "%1" 时的常规场景）
  for (const arg of nonFlagArgs) {
    try {
      const resolved = path.resolve(arg);
      if (checkFileExists(resolved)) {
        return resolved;
      }
    } catch {
      // 忽略非法路径格式
    }
  }

  // 2. 容错回退：若历史安装未加引号导致 "新建 文本文档.txt" 被按空格拆成多段，尝试按连续段空格重拼
  for (let start = 0; start < nonFlagArgs.length; start++) {
    for (let end = nonFlagArgs.length; end > start + 1; end--) {
      const joined = nonFlagArgs.slice(start, end).join(' ');
      try {
        const resolved = path.resolve(joined);
        if (checkFileExists(resolved)) {
          return resolved;
        }
      } catch {
        // 忽略非法路径格式
      }
    }
  }

  return null;
}
