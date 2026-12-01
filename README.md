# MarkForge（墨拓笔记）

> **纯本地、不联网、完全免费的桌面端 Markdown 创作与知识库工作台。**

基于 **Electron + React + TypeScript + Vditor** 构建，所有渲染依赖（KaTeX、highlight.js、Mermaid）内置于本地离线资源，无需账号与联网即可完成日常笔记、双链知识管理、新媒体排版、幻灯片演示与多格式离线导出。

---

## 核心特性

### 1. 创作与排版引擎
- **四视图协同**：默认 **所见即所得 (WYSIWYG)**，支持 **即时渲染 (IR)**、**源代码**（`Ctrl+/`）与 **分屏预览**，代码块编辑态与预览态样式完全统一。
- **富媒体与表格**：原生支持 KaTeX 数学公式、Mermaid 图表、Callout 提示块与防遮挡块工具栏；提供 8×10 可视化插表器及 `Tab` 跳格/增行、行列表达格式化等表格控制工具箱。
- **本地图片闭环**：剪贴板截图或拖入图片自动保存至同级 `./assets/`，通过 `mf-asset://` 协议无感渲染；支持正文限高防撑满、边角拖拽缩放（`![alt|width](src)` 持久化）与灯箱大图预览。

### 2. 本地知识库与 `[[WikiLink]]` 双链
- **工作区管理与守护**：支持深层目录树懒加载、多标签页 1.5s 防抖自动保存、`CRLF / LF` 换行符转换，重启自动恢复上次工作区与未保存草稿。
- **极速检索与命令面板**：`Ctrl+P` 支持最近打开与工作区文件模糊跳转，输入 `>` 唤起全局命令面板；侧边栏支持「当前文档 / 整个工作区」双模式检索及多级大纲导航（`Ctrl+Alt+O`）。
- **双链与关系图谱**：编辑器输入 `[[` 自动补全工作区笔记，`Ctrl + Click` 秒跳目标文档；侧栏「双链」面板展示出链、反链与孤立链一键建档，配合交互式 SVG 知识关系图谱总览全局关联。

### 3. 导出、新媒体排版与可选同步
- **高保真离线导出**：支持纯净 A4 **PDF**、离线自包含主题化 **HTML**、整页拼接 **PNG 长图**、`.md` 与 `.txt`；`Ctrl+Shift+P` 可直接进入幻灯片全屏放映。
- **公众号 / 知乎排版与知识卡片**：内置 4 套内联 CSS 主题一键复制富文本（支持外链自动转文末脚注），并可按 `---` 分页生成 3:4 / 1:1 社交知识卡片 PNG。
- **Git / WebDAV 同步中心（可选）**：所有编辑全程纯本地运行；需要备份或跨设备同步时，可在内置图形化同步中心手动执行 Git Diff/提交/推送或 WebDAV 增量同步。

---

## 技术栈

| 模块 | 选型 |
| :--- | :--- |
| 桌面端与 IPC | Electron 33 + Node / TypeScript（`mf-asset://` 本地资产协议与分域 IPC） |
| 前端与 UI | React 18 + TypeScript + Vite 5 + Tailwind CSS 3 + Radix UI + `cmdk` + Lucide |
| 编辑器与渲染 | Vditor 3（离线 KaTeX + highlight.js + Mermaid） |
| 工程与打包 | Vitest 单元测试 + `electron-builder` (NSIS) + C# 原生安装/卸载器 |

---

## 项目结构

```text
EvolutionText/
├── electron/                 # Electron 主进程、preload 桥接与分域 IPC（window / file / export / installer / sync）
├── src/
│   ├── components/           # 编辑器、侧栏（文件树/大纲/检索/双链）、弹窗（发布排版/图谱/同步/命令面板/幻灯片）
│   ├── hooks/                # 标签页、工作区、全局快捷键与代码块同步 Hooks
│   ├── utils/                # 导出渲染、富文本排版、WikiLink 解析、图片缩放、会话恢复与表格操作
│   ├── styles/               # 模块化样式（tokens / ui-popovers / editor-core / code-block / mermaid）
│   ├── __tests__/            # Vitest 自动化测试套件
│   └── data/changelog.json   # 版本更新日志数据源
├── scripts/                  # 版本同步脚本与 C# 安装/卸载器
├── public/                   # 离线 Vditor 静态资源
└── resources/                # 图标与构建期卸载程序
```

---

## 快速开始

环境要求：**Node.js 18+**（Windows 打包需内置 .NET Framework 4.x `csc.exe`）。

```bash
# 安装依赖与运行单元测试
npm install
npm test

# 方式 A：构建生产产物并启动桌面端
npm run build:renderer && npm run build:electron && npm start

# 方式 B：Vite 热更新联调（终端 1 启动前端，终端 2 连接热更新启动 Electron）
npm run dev
# PowerShell 终端 2:
# $env:VITE_DEV_SERVER_URL="http://localhost:5173"; npm run build:electron && npm start

# 打包 Windows 安装包（自动同步 changelog.json 最新版本并输出至 release/）
npm run dist
```

---

## 常用快捷键

| 功能 | 快捷键 |
| :--- | :--- |
| 快速打开 / 全局命令面板 (`>`) | `Ctrl + P` |
| 页内查找 / 替换 | `Ctrl + F` / `Ctrl + H` |
| 工作区全文检索 / 大纲视图 | `Ctrl + Shift + F` / `Ctrl + Alt + O` |
| 折叠侧边栏 | `Ctrl + \` 或 `Alt + 1` |
| 双链补全 / 跳转笔记 | 输入 `[[` / `Ctrl + Click` |
| 表格器 / 源代码模式 | `Ctrl + T` / `Ctrl + /` |
| 昼夜主题 / 禅模式 / 幻灯片 | `Ctrl + Shift + L` / `F11` / `Ctrl + Shift + P` |
| 新建 / 打开 / 打开文件夹 / 保存 | `Ctrl + N` / `Ctrl + O` / `Ctrl + Shift + O` / `Ctrl + S` |
| 快捷键速查手册 / 开发者工具 | `F1` / `F12` |
