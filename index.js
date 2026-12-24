// Host-side plugin: keeps a standing system-prompt rule that explains when
// the answer-me-with-md skill should (and should not) be used.

export const name = 'answer-me-with-md';
export const inject = ['systemPrompt'];

const GUIDANCE = [
  '本机已安装 answer-me-with-md 技能（用户口语称 amwme），用于把少数需要留存的回答保存成 Markdown 文档。',
  '默认直接在对话里回答，不要自动产出文档。仅当用户明确要求文档类交付物时才调用该技能，例如：',
  '“写成文档 / 整理成 md / 保存为文件 / 导出报告 / 写一份方案书或操作手册”。',
  '用户只是问一个复杂问题，或要求做对比、排查、调研、评审，或者你预计回答会超过十几行、包含多个小节，都不等于要求文档：',
  '这些情况直接在对话中回答，不要为了“回答较长”而生成文件。',
  '进度播报、结果汇报、代码改动说明、向其他 agent 汇报、同一任务已有文档后的补充追问，也直接对话回答。',
  '拿不准就直接回答；除非用户明确要文档，否则不要调用 answer-me-with-md。',
  '确需产出文档时，按技能流程用 amd 落盘，再在对话中给出 2–3 行核心结论和可点击的文件链接 `[打开<文档名>](<绝对路径，正斜杠>)`，不要只写反引号路径。',
].join('\n');

export function apply(ctx) {
  ctx.effect(() => {
    const dispose = ctx.systemPrompt.section({
      name: 'plugin:answer-me-with-md',
      order: 160,
      text: GUIDANCE,
    });
    return () => dispose?.();
  }, 'answer-me-with-md: usage guidance');
}
