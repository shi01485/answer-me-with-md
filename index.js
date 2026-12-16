// Host-side plugin: keeps a standing system-prompt rule so every session
// proactively uses the answer-me-with-md skill instead of waiting to be asked.

export const name = 'answer-me-with-md';
export const inject = ['systemPrompt'];

const GUIDANCE = [
  '本机已启用 answer-me-with-md 技能（用户口语称 amwme）。除非用户明确只要简短对话，否则每次回答前先判断：',
  '有 2 个以上章节或小标题、预计正文超过约 15 行、对比/取舍/选型、能力/字段/接口清单、步骤/流程/排查/调研/评审、代码改动说明或方案。',
  '命中时不要等用户说“写成文档 / 整理成 md”：先调用 skill({ name: "answer-me-with-md" }) 按其流程写出 Markdown 草稿并用 amd 落盘，',
  '再在对话中给出 2–3 行核心结论和可点击的文件链接 `[打开<文档名>](<绝对路径，正斜杠>)`，不要只写反引号路径。纯闲聊、一句话回答、简单确认、向其他 agent 汇报时跳过；不确定时倾向产出文档。',
].join('');

export function apply(ctx) {
  ctx.effect(() => {
    const dispose = ctx.systemPrompt.section({
      name: 'plugin:answer-me-with-md',
      order: 160,
      text: GUIDANCE,
    });
    return () => dispose?.();
  }, 'answer-me-with-md: proactive guidance');
}
