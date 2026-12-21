# `docx-viewer` 独立模块

面向 React + `docx-preview` 的零宿主耦合只读 Word（`.docx`）查看器模块。内部不引用 MarkForge 的 Electron IPC、Tabs、Editor 或全局 Store，可通过整目录复制抽离到任意 React 项目中复用。

## 外部依赖

- `react`
- `lucide-react`
- `docx-preview`
- `jszip`

## 使用方式

```tsx
import { DocxViewer } from './modules/docx-viewer';

<DocxViewer
  fileName="报告.docx"
  filePath={path}
  loadBinary={(p) => window.electronAPI.readFileBinary(p)}
  theme="light"
/>
```
