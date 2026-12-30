/**
 * @file src/utils/noteTemplates.ts
 * @description 内置 Markdown 笔记模板库、动态变量插值（日期/时间/标题/星期）与每日日记路径生成
 * @module 笔记模板模块
 */

export interface NoteTemplate {
  id: string;
  name: string;
  description: string;
  category: '内置' | '工作区';
  defaultFileName: string;
  content: string;
}

const WEEKDAYS_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function formatTemplateDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatTemplateTime(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 渲染模板占位符：{{title}} / {{date}} / {{time}} / {{datetime}} / {{weekday}}
 */
export function renderTemplateContent(template: string, title: string, now = new Date()): string {
  const date = formatTemplateDate(now);
  const time = formatTemplateTime(now);
  const datetime = `${date} ${time}`;
  const weekday = WEEKDAYS_ZH[now.getDay()];

  return template
    .replace(/\{\{\s*title\s*\}\}/gi, title || '未命名笔记')
    .replace(/\{\{\s*date\s*\}\}/gi, date)
    .replace(/\{\{\s*time\s*\}\}/gi, time)
    .replace(/\{\{\s*datetime\s*\}\}/gi, datetime)
    .replace(/\{\{\s*weekday\s*\}\}/gi, weekday);
}

export function buildDailyNoteInfo(now = new Date()): {
  dirName: string;
  fileName: string;
  title: string;
  content: string;
} {
  const date = formatTemplateDate(now);
  const weekday = WEEKDAYS_ZH[now.getDay()];
  return {
    dirName: 'Journal',
    fileName: `${date}.md`,
    title: `${date} ${weekday}`,
    content: renderTemplateContent(
      `---\ntitle: "{{date}} 日记"\ndate: {{date}}\ntags:\n  - daily\n---\n\n# {{date}} {{weekday}}\n\n## 今日重点\n\n- [ ] \n- [ ] \n- [ ] \n\n## 随手记录\n\n- \n\n## 今日复盘\n\n- **收获**：\n- **待跟进**：\n`,
      `${date} ${weekday}`,
      now
    ),
  };
}

export const BUILTIN_NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'builtin-daily',
    name: '每日日记 (Daily Note)',
    description: '含今日重点、随手记录与晚间复盘',
    category: '内置',
    defaultFileName: '{{date}}.md',
    content: `---\ntitle: "{{date}} 日记"\ndate: {{date}}\ntags:\n  - daily\n---\n\n# {{date}} {{weekday}}\n\n## 今日重点\n\n- [ ] \n- [ ] \n- [ ] \n\n## 随手记录\n\n- \n\n## 今日复盘\n\n- **收获**：\n- **待跟进**：\n`,
  },
  {
    id: 'builtin-meeting',
    name: '会议纪要',
    description: '参会人员、议题讨论、结论与 Action Items',
    category: '内置',
    defaultFileName: '会议纪要-{{date}}.md',
    content: `---\ntitle: "{{title}}"\ndate: {{date}}\ntags:\n  - meeting\n---\n\n# {{title}}\n\n- **时间**：{{datetime}}（{{weekday}}）\n- **参会人**：\n- **主持人**：\n\n## 会议议题\n\n1. \n2. \n\n## 关键结论\n\n- \n\n## 待办行动 (Action Items)\n\n| 事项 | 负责人 | 截止日期 | 状态 |\n| :--- | :--- | :---: | :---: |\n|  |  | {{date}} | 待处理 |\n`,
  },
  {
    id: 'builtin-weekly',
    name: '工作周报',
    description: '本周进展、风险问题与下周计划',
    category: '内置',
    defaultFileName: '周报-{{date}}.md',
    content: `---\ntitle: "{{title}}"\ndate: {{date}}\ntags:\n  - weekly\n---\n\n# {{title}}\n\n> 周期：{{date}}\n\n## 本周完成\n\n- \n\n## 进行中\n\n- \n\n## 风险与阻塞\n\n- 无\n\n## 下周计划\n\n- [ ] \n`,
  },
  {
    id: 'builtin-reading',
    name: '读书 / 学习笔记',
    description: '元数据卡片、核心摘要、金句与个人思考',
    category: '内置',
    defaultFileName: '读书笔记-{{date}}.md',
    content: `---\ntitle: "{{title}}"\ndate: {{date}}\nauthor: ""\ntags:\n  - reading\n---\n\n# {{title}}\n\n> [!NOTE]\n> 一句话总结：\n\n## 核心观点\n\n1. \n2. \n3. \n\n## 精彩摘录\n\n> \n\n## 我的思考与实践\n\n- \n`,
  },
  {
    id: 'builtin-tech-spec',
    name: '技术方案设计 (RFC)',
    description: '背景目标、方案对比、架构设计与风险评估',
    category: '内置',
    defaultFileName: '方案-{{date}}.md',
    content: `---\ntitle: "{{title}}"\ndate: {{date}}\nstatus: draft\ntags:\n  - spec\n---\n\n# {{title}}\n\n## 1. 背景与目标\n\n- **背景**：\n- **目标**：\n- **非目标**：\n\n## 2. 方案设计\n\n\`\`\`mermaid\ngraph LR;\n    A[输入] --> B[处理核心];\n    B --> C[输出];\n\`\`\`\n\n## 3. 风险与回滚策略\n\n- \n\n## 4. 里程碑\n\n- [ ] 开发实现\n- [ ] 测试验证\n- [ ] 上线发布\n`,
  },
];
