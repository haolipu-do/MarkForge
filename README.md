# MarkForge（墨拓笔记）

> **简洁、本地优先、完全免费的桌面端 Markdown 创作与知识库工作台。**

MarkForge 基于 **Electron + React + TypeScript + Vditor** 构建，内置离线渲染资源与高对比度深/浅双色主题，无需联网、无付费墙与功能限制，兼顾日常笔记记录、技术文档编写、知识库检索与演示汇报需求。

---

## 核心定位

- **本地优先与完全免费**：文档与图片附件全量存储于本地磁盘，内置离线语法高亮、公式与图表渲染依赖，开箱即用。
- **所见即所得与多视图协同**：默认提供平滑直观的「所见即所得」写作体验，同时保留「即时渲染 (IR)」「纯文本源码」「分屏预览」以满足不同场景习惯。
- **工程化与键盘流效率**：围绕高频编辑动作提供全局命令面板、页内与跨文件检索、专业表格控制引擎、图片自由缩放及零阻塞原生弹窗。

---

## 主要功能

### 1. 多视图编辑、统一代码高亮与图片自由排版
- **四模式无缝切换**：默认 **所见即所得 (WYSIWYG)**，支持 **即时渲染 (IR)**、**源代码模式**（`Ctrl+/`）与 **分屏预览**，并在工具栏与状态栏同步高亮显示当前模式。
- **代码块编辑/预览统一**：基于 `highlight.js` 与透明编辑叠层同步机制，在编辑代码块时即可实时呈现与预览一致的语法配色、左侧行号与语言徽章。
- **专业排版与防遮挡增强**：原生支持 KaTeX 行内/块级数学公式、Mermaid 流程图/图表、`> [!NOTE]` / `> [!WARNING]` 提示卡片、右下角「快捷排版」一键插块浮窗，以及全场景块浮动工具栏顶边越界自动隐藏机制。
- **本地图片无感落盘与自由缩放**：
  - 粘贴截图、拖入本地图片或右键插图时自动存入同级 `./assets/` 目录（未保存草稿暂存 `draft-assets/`），通过 `mf-asset://` 资产协议实现开发态与打包态相对路径无感渲染；
  - 正文图片默认限制最大展示高度（`420px`）以保持高信息密度，单击图片即可唤起视口裁剪防穿模的**自由拖拽缩放框**与 `25% / 50% / 75% / 100% / 重置` 快捷胶囊（采用 `![alt|width](src)` 标准语法持久化），并支持双击或右键呼出**大图灯箱预览**及在资源管理器中定位。

### 2. 现代化表格编辑引擎
- 默认以 **100% 内容区宽度** 自适应显示，兼顾单元格折行与表内行内代码单行清晰展示。
- 提供 **8×10 可视化网格插表器**、**14 项表格控制工具箱** 与表格内悬浮快捷胶囊，支持 `Tab` / `Shift+Tab` 连续跳格及末格自动增行、`Ctrl+Enter` 插入下方行、`Alt+方向键` 移动行列、列对齐与源码对齐格式化。

### 3. 工作区知识库、跨文件检索与会话守护
- **目录树与文件操作**：支持打开本地文件夹作为知识库与 3 层以上深层子目录懒加载；内置原生弹窗支持新建 Markdown 文档/文件夹、重命名、移入回收站（重命名/删除文件夹自动联动更新旗下已打开标签页）及目录刷新；点击工作区图片直接弹出高清预览；支持 Windows 系统右键「打开方式」直接启动并关联 `.md` / `.markdown` 文件，启动/二次唤醒自动置前显示。
- **多标签、自动保存与会话恢复**：支持多文档标签页切换、状态栏 1.5s 防抖自动保存、`CRLF / LF` 真实换行符探测与读写转换、关闭未保存文档拦截确认弹窗；支持启动自动恢复上次工作区、打开的标签页、未保存草稿内容及最近打开文件历史。
- **高效导航与双模式检索**：内置 `Ctrl+P` 快速打开（含最近打开历史，输入 `>` 即可切换为覆盖 27 项操作的**全局命令面板**）、侧边栏多级标题大纲虚拟树跳转（`Ctrl+Alt+O`）、侧栏**「当前文档 / 整个工作区」**双模式全文检索（支持大小写切换 `Aa`、按文件分组与直达匹配位置），以及编辑区右上角 `Ctrl+F` / `Ctrl+H` 高亮查找与批量替换。

### 4. 专注写作、幻灯片演示与高保真离线导出
- **写作辅助**：提供高对比昼夜主题切换（`Ctrl+Shift+L`）、沉浸式禅模式（`F11`）、打字机模式（光标垂直居中）、专注模式（高亮当前段落）、窗口置顶（`Ctrl+Shift+T`）与 `F12` 开发者模式。
- **幻灯片放映**：使用 `---` 分页后可按 `Ctrl+Shift+P` 一键全屏演示（智能跳过文档头 YAML 与代码块内 `---`），基于完整 Vditor 渲染管线呈现公式、Mermaid 图表、表格与代码高亮。
- **高保真多格式导出**：支持导出为纯净 A4 **PDF**（离屏排版 + `@media print` 隔离）、离线自包含主题化 **HTML**（内联 KaTeX 字体、代码配色、Mermaid SVG 与昼夜主题）、全文档分段无缝拼接 **PNG 长图**、**Markdown (`.md`)** 及 **纯文本 (`.txt`)**。

---

## 技术栈

| 领域 | 选型与说明 |
| :--- | :--- |
| **桌面框架** | Electron 33 + Node/TypeScript（按窗口、文件、导出、安装分域封装 IPC，内置 `mf-asset://` 资产协议） |
| **前端界面** | React 18 + TypeScript + Vite 5 + Tailwind CSS 3 + Lucide Icons |
| **无头组件库** | Radix UI（`Dialog` / `DropdownMenu` / `Tooltip`）+ `cmdk` |
| **编辑器内核** | Vditor 3（全本地离线静态资源 + KaTeX + highlight.js + Mermaid） |
| **测试体系** | Vitest（核心字数大纲统计、换行符转换、路径联动、图片缩放解析、幻灯片分页及会话持久化测试） |
| **打包与安装** | `electron-builder` (NSIS) + C# WinForms 原生单文件自解压安装/卸载器 |

---

## 项目结构

```text
EvolutionText/
├── electron/                 # Electron 主进程与预加载桥接
│   ├── main.ts               # 应用生命周期、单实例与冷启动文件打开、Windows 关联、mf-asset:// 协议
│   ├── preload.ts            # contextBridge 安全暴露 window.electronAPI
│   └── ipc/                  # 分域 IPC 处理器（windowIpc / fileIpc / exportIpc / installerIpc）
├── src/
│   ├── App.tsx               # 应用主框架、会话恢复与页面布局编排
│   ├── components/
│   │   ├── ui/               # 通用无头原语封装（Modal / DropdownMenu / Tooltip / CloseButton / Kbd）
│   │   ├── editor/           # 编辑器悬浮子组件（ImageResizeOverlay / SlashInsertMenu / TableQuickPill / LinkHoverTooltip）
│   │   ├── header/           # 顶部菜单栏与窗口控制按钮
│   │   ├── sidebar/          # 文件树（含深层懒加载）、实时虚拟大纲与跨文件全文检索面板
│   │   ├── context-menu/     # 右键上下文菜单链接、图片与表格子菜单
│   │   └── *.tsx             # Editor / EditorFindBar / ImagePreviewModal / QuickOpenModal / SlideViewer / StatusBar 等
│   ├── hooks/                # 业务与编辑器状态 Hooks（useTabs / useWorkspace / useGlobalShortcuts / useCodeBlockSync 等）
│   ├── utils/                # 导出渲染、图片缩放、会话持久化、表格引擎、命令分发、链接锚点定位与字数大纲统计
│   ├── styles/               # 模块化样式（tokens / ui-popovers / editor-core / code-block / mermaid）
│   ├── __tests__/            # Vitest 核心自动化单元测试套件
│   ├── constants/            # 默认欢迎引导文档等静态常量
│   ├── data/                 # 多版本更新日志数据源（changelog.json）
│   └── types/                # ElectronAPI 等渲染进程类型声明
├── scripts/                  # 版本同步脚本、图标生成脚本与 C# 安装/卸载器源码
├── public/                   # 离线 Vditor 静态资源
└── resources/                # 应用图标与构建期生成的卸载程序
```

---

## 快速开始

### 环境要求
- **Node.js** 18+ & **npm**
- Windows 打包需要系统内置 .NET Framework 4.x `csc.exe`（用于编译原生安装/卸载器）

### 安装依赖、测试与本地开发

```bash
# 安装项目依赖
npm install

# 运行核心单元测试（Vitest）
npm test

# 方式 A：构建生产产物后启动 Electron 桌面窗口
npm run build:renderer && npm run build:electron && npm start

# 方式 B：Vite 热更新联调（终端 1 启动前端服务，终端 2 连接热更新地址启动 Electron）
npm run dev
# PowerShell 终端 2：
# $env:VITE_DEV_SERVER_URL="http://localhost:5173"; npm run build:electron && npm start
```

### 构建与打包发布

```bash
# 全量构建生产产物（卸载器 + Vite 渲染层 + Electron 主进程 TypeScript 编译）
npm run build

# 同步版本与日志并打包 Windows 安装包（输出至 release/ 目录）
npm run dist
```

打包完成后可在 `release/` 目录获取：
- `MarkForge-Installer.exe`：原生极速单文件安装向导（支持无感原位覆盖升级并保留配置）
- `MarkForge Setup <version>.exe`：标准 NSIS 安装包

---

## 常用快捷键速览

| 操作 | 快捷键 | 说明 |
| :--- | :--- | :--- |
| 快速打开 / 全局命令面板 | `Ctrl + P` | 模糊检索最近/工作区文档，输入 `>` 切换至全局命令面板 |
| 页内查找 / 替换 | `Ctrl + F` / `Ctrl + H` | 编辑区聚焦时打开页内高亮查找替换栏 |
| 侧栏全文检索 | `Ctrl + Shift + F` | 打开左侧搜索面板（支持「当前文档 / 整个工作区」双模式） |
| 切换大纲导航视图 | `Ctrl + Alt + O` | 快速打开并定位侧边栏多级标题大纲树 |
| 折叠 / 展开侧边栏 | `Ctrl + \` / `Alt + 1` | 一键收起或展开左侧导航栏 |
| 新建 / 保存 / 另存为 | `Ctrl + N` / `Ctrl + S` / `Ctrl + Shift + S` | 新建标签页、立即写入或另存副本 |
| 打开文件 / 文件夹 | `Ctrl + O` / `Ctrl + Shift + O` | 选择本地文档或打开知识库工作区 |
| 标题转换 / 恢复正文 | `Ctrl + 1 ~ 6` / `Ctrl + 0` | 将当前行或选中文本设为 H1~H6 或正文 |
| 下划线 / 数学公式块 | `Ctrl + U` / `Ctrl + Shift + M` | 插入 `<u>` 下划线或独立 KaTeX 公式块 |
| 插入与管理表格 | `Ctrl + T` | 表外唤起网格插表器，表内打开表格工具箱 |
| 源代码模式切换 | `Ctrl + /` | 富文本编辑与纯源码视图快速切换 |
| 开发者模式 | `F12` | 打开 / 关闭 Chromium DevTools 面板 |
| 昼夜主题 / 禅模式 / 幻灯片 | `Ctrl + Shift + L` / `F11` / `Ctrl + Shift + P` | 切换深浅主题、全屏专注写作或 PPT 放映 |
| 快捷键速查手册 | `F1` | 随时查看完整快捷键列表 |

---
