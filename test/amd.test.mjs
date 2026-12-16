import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = path.join(ROOT, 'skills', 'answer-me-with-md', 'scripts', 'amd.mjs');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const F = '```';

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amd-test-'));
  const cwd = path.join(dir, 'work');
  const home = path.join(dir, 'home');
  fs.mkdirSync(cwd);
  return { dir, cwd, home, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

function run(args, sb, input) {
  const res = spawnSync(process.execPath, [CLI, ...args], {
    cwd: sb.cwd,
    input,
    encoding: 'utf8',
    env: { ...process.env, AM_MD_HOME: sb.home },
  });
  return { code: res.status, out: res.stdout || '', err: res.stderr || '' };
}

function draft(bodyLines, front) {
  const head = front || ['---', 'title: 测试文档', 'subtitle: 一句话摘要', 'file: test-doc', 'date: 2026-12-16', '---'];
  return head.concat(bodyLines).join('\n') + '\n';
}

const GOOD_BODY = [
  '核心结论先写在这里。',
  '',
  '## 流程图',
  '',
  F + 'mermaid',
  'flowchart LR',
  '  A[用户提问] --> B{复杂?}',
  '  B -->|是| C[写草稿]',
  '  B -->|否| D[直接回答]',
  F,
  '',
  '## 状态图',
  '',
  F + 'mermaid',
  'stateDiagram-v2',
  '  [*] --> Draft',
  '  Draft --> Done: 通过',
  '  Done --> [*]',
  F,
  '',
  '## 时序图',
  '',
  F + 'mermaid',
  'sequenceDiagram',
  '  participant U as 用户',
  '  participant A as Agent',
  '  U->>A: 提问',
  '  alt 需要文档',
  '    A-->>U: 给路径',
  '  else 不需要',
  '    A-->>U: 直接回答',
  '  end',
  F,
  '',
  '## ER 图',
  '',
  F + 'mermaid',
  'erDiagram',
  '  DOCUMENT ||--o{ DIAGRAM : contains',
  '  DOCUMENT {',
  '    string title',
  '  }',
  F,
  '',
  '## 类图',
  '',
  F + 'mermaid',
  'classDiagram',
  '  class Answer {',
  '    +string title',
  '    +render()',
  '  }',
  '  Answer "1" --> "*" MermaidDiagram : contains',
  F,
  '',
];

test('--version 与 package.json 一致', () => {
  const sb = sandbox();
  try {
    const r = run(['--version'], sb);
    assert.equal(r.code, 0);
    assert.equal(r.out.trim(), 'answer-me-with-md ' + PKG.version);
  } finally { sb.cleanup(); }
});

test('render 写 front matter、保留 mermaid、统计 5 张图', () => {
  const sb = sandbox();
  try {
    const r = run(['render', '-'], sb, draft(GOOD_BODY));
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /^✓ /m);
    assert.match(r.out, /5 张图/);
    const out = path.join(sb.cwd, '.tmp', 'answers', 'test-doc.md');
    assert.ok(fs.existsSync(out));
    const text = fs.readFileSync(out, 'utf8');
    assert.ok(text.startsWith('# 测试文档\n\n*一句话摘要*\n\n> date: 2026-12-16\n\n核心结论'));
    assert.ok(!text.includes('title: 测试文档'));
    assert.equal((text.match(/```mermaid/g) || []).length, 5);
  } finally { sb.cleanup(); }
});

test('重名追加 -2，不覆盖旧文档', () => {
  const sb = sandbox();
  try {
    const body = draft(['## 节', '内容'], ['---', 'title: 同名', 'file: same', '---']);
    assert.equal(run(['render', '-'], sb, body).code, 0);
    assert.equal(run(['render', '-'], sb, body).code, 0);
    const dir = path.join(sb.cwd, '.tmp', 'answers');
    assert.ok(fs.existsSync(path.join(dir, 'same.md')));
    assert.ok(fs.existsSync(path.join(dir, 'same-2.md')));
  } finally { sb.cleanup(); }
});

test('--replace 覆盖、--title 生效、-o 传目录时拼 slug', () => {
  const sb = sandbox();
  try {
    const out = path.join(sb.cwd, 'out.md');
    assert.equal(run(['render', '-', '-o', out], sb, draft(['旧正文'])).code, 0);
    const r2 = run(['render', '-', '--replace', out, '--title', '新标题'], sb, draft(['新正文']));
    assert.equal(r2.code, 0, r2.out);
    const text = fs.readFileSync(out, 'utf8');
    assert.ok(text.startsWith('# 新标题'));
    assert.ok(text.includes('新正文') && !text.includes('旧正文'));
    const dir = path.join(sb.cwd, 'docsdir');
    fs.mkdirSync(dir);
    const r3 = run(['render', '-', '-o', dir], sb, draft(['正文'], ['---', 'file: in-dir', '---']));
    assert.equal(r3.code, 0, r3.out);
    assert.ok(fs.existsSync(path.join(dir, 'in-dir.md')));
  } finally { sb.cleanup(); }
});

test('check 只校验不落盘', () => {
  const sb = sandbox();
  try {
    const r = run(['check', '-'], sb, draft(GOOD_BODY));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /✓ 草稿有效.*5 张图/);
    assert.ok(!fs.existsSync(path.join(sb.cwd, '.tmp')));
    assert.ok(!fs.existsSync(sb.home));
  } finally { sb.cleanup(); }
});

test('多个错误一次列出，stdin 草稿存到 drafts/', () => {
  const sb = sandbox();
  try {
    const body = [
      '正文', '',
      F + 'mermaid', 'flowchart LR', '  subgraph g1', '    A --> B', F, '',
      F + 'mermaid', 'sequenceDiagram', '  alt 分支', '  A->>B: x', F, '',
      F + 'mermaid', 'foo', F, '',
      F + 'mermaid', F, '',
      F + 'mermaid', 'flowchart XX', '  click A call cb', '  A --> B["未闭合', F, '',
      F + 'mermaid', '---', 'theme: base', F, '',
    ];
    const raw = draft(body);
    const r = run(['render', '-'], sb, raw);
    assert.equal(r.code, 1);
    assert.match(r.out, /subgraph 缺少对应的 end/);
    assert.match(r.out, /alt 缺少对应的 end/);
    assert.match(r.out, /mermaid 首行应为图类型/);
    assert.match(r.out, /mermaid 图是空的/);
    assert.match(r.out, /方向只能是/);
    assert.match(r.out, /click 交互指令/);
    assert.match(r.out, /双引号未闭合/);
    assert.match(r.out, /配置块缺少结束的 ---/);
    const m = r.out.match(/draft: (.+)/);
    assert.ok(m, r.out);
    assert.equal(fs.readFileSync(m[1].trim(), 'utf8'), raw);
    assert.ok(!fs.existsSync(path.join(sb.cwd, '.tmp')));
  } finally { sb.cleanup(); }
});

test('未闭合的围栏报行号', () => {
  const sb = sandbox();
  try {
    const r = run(['check', '-'], sb, draft(['```js', 'const a = 1;']));
    assert.equal(r.code, 1);
    assert.match(r.out, /✗ L\d+ 未闭合的代码块/);
  } finally { sb.cleanup(); }
});

test('更长的围栏包住内层围栏，不提前闭合也不误校验内层 mermaid', () => {
  const sb = sandbox();
  try {
    const four = '````';
    const body = [
      four + 'markdown',
      F + 'mermaid',
      'not a diagram',
      F,
      four,
      '',
      '正文结束。',
    ];
    const r = run(['check', '-'], sb, draft(body));
    assert.equal(r.code, 0, r.out);
  } finally { sb.cleanup(); }
});

test('flowchart 校验 subgraph 嵌套、缺 end、保留字 end', () => {
  const sb = sandbox();
  try {
    const missing = run(['check', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  subgraph s1', '    A --> B', F]));
    assert.equal(missing.code, 1);
    assert.match(missing.out, /subgraph 缺少对应的 end/);
    const nested = run(['check', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  subgraph a', '    subgraph b', '    end', '  end', F]));
    assert.equal(nested.code, 1);
    assert.match(nested.out, /不要嵌套 subgraph/);
    const stray = run(['check', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  A --> B', '  end', F]));
    assert.equal(stray.code, 1);
    assert.match(stray.out, /保留字/);
    const ok = run(['check', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  subgraph s1', '    A --> B', '  end', F]));
    assert.equal(ok.code, 0, ok.out);
  } finally { sb.cleanup(); }
});

test('sequence 校验 alt/loop/opt/box 缺 end 与多余 end', () => {
  const sb = sandbox();
  try {
    const missing = run(['check', '-'], sb, draft([F + 'mermaid', 'sequenceDiagram', '  loop 重试', '    A->>B: ping', F]));
    assert.equal(missing.code, 1);
    assert.match(missing.out, /loop 缺少对应的 end/);
    const extra = run(['check', '-'], sb, draft([F + 'mermaid', 'sequenceDiagram', '  A->>B: hi', '  end', F]));
    assert.equal(extra.code, 1);
    assert.match(extra.out, /多余的 end/);
    const ok = run(['check', '-'], sb, draft([F + 'mermaid', 'sequenceDiagram', '  box 角色组', '    participant A', '  end', '  opt 可选', '    A->>A: 自检', '  end', F]));
    assert.equal(ok.code, 0, ok.out);
  } finally { sb.cleanup(); }
});

test('state/class/er 的 {} 配对校验，ER 关系基数不误报', () => {
  const sb = sandbox();
  try {
    for (const head of ['stateDiagram-v2', 'classDiagram', 'erDiagram']) {
      const r = run(['check', '-'], sb, draft([F + 'mermaid', head, '  A {', '    field int', F]));
      assert.equal(r.code, 1, head);
      assert.match(r.out, /缺少对应的 }/);
    }
    const er = run(['check', '-'], sb, draft([F + 'mermaid', 'erDiagram', '  A ||--o{ B : has', '  A }|--|{ C : many', '  A {', '    string name', '  }', F]));
    assert.equal(er.code, 0, er.out);
  } finally { sb.cleanup(); }
});

test('classDef/style 仅给建议不阻止写入', () => {
  const sb = sandbox();
  try {
    const r = run(['render', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  classDef hot fill:#f00', '  style A fill:#eee', '  A --> B', F]));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /⚠ L\d+ 建议去掉 classDef/);
    assert.match(r.out, /⚠ L\d+ 建议去掉 style/);
  } finally { sb.cleanup(); }
});

test('mermaid 配置块与 script 检查', () => {
  const sb = sandbox();
  try {
    const ok = run(['check', '-'], sb, draft([F + 'mermaid', '---', 'title: demo', '---', 'flowchart LR', '  A --> B', F]));
    assert.equal(ok.code, 0, ok.out);
    // 引号里的 script 同样拦下：Mermaid 会按 HTML 渲染标签内容
    const script = run(['check', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  A["<script>alert(1)</script>"]', F]));
    assert.equal(script.code, 1);
    assert.match(script.out, /不要写 <script>/);
    const badScript = run(['check', '-'], sb, draft([F + 'mermaid', 'flowchart LR', '  A --> B<script>', F]));
    assert.equal(badScript.code, 1);
    assert.match(badScript.out, /不要写 <script>/);
  } finally { sb.cleanup(); }
});

test('config set outDir 生效，render 写入该目录，可 reset', () => {
  const sb = sandbox();
  try {
    const dir = path.join(sb.dir, 'my-docs');
    const set = run(['config', 'set', 'outDir', dir], sb);
    assert.equal(set.code, 0, set.out);
    assert.equal(run(['config', 'get', 'outDir'], sb).out.trim(), dir);
    const r = run(['render', '-'], sb, draft(['正文'], ['---', 'file: in-outdir', '---']));
    assert.equal(r.code, 0, r.out);
    assert.ok(fs.existsSync(path.join(dir, 'in-outdir.md')));
    assert.equal(run(['config', 'reset', 'outDir'], sb).code, 0);
    assert.equal(run(['config', 'get', 'outDir'], sb).out.trim(), '');
  } finally { sb.cleanup(); }
});

test('clean 按修改时间删除，--dry-run 不动文件', () => {
  const sb = sandbox();
  try {
    const docs = path.join(sb.home, 'docs');
    const drafts = path.join(sb.home, 'drafts');
    fs.mkdirSync(docs, { recursive: true });
    fs.mkdirSync(drafts, { recursive: true });
    const oldDoc = path.join(docs, 'old.md');
    const newDoc = path.join(docs, 'new.md');
    const oldDraft = path.join(drafts, 'old.md');
    fs.writeFileSync(oldDoc, 'x');
    fs.writeFileSync(newDoc, 'x');
    fs.writeFileSync(oldDraft, 'x');
    const old = new Date(Date.now() - 40 * 86400000);
    fs.utimesSync(oldDoc, old, old);
    fs.utimesSync(oldDraft, old, old);
    const dry = run(['clean', '--days', '30', '--dry-run'], sb);
    assert.equal(dry.code, 0, dry.out);
    assert.match(dry.out, /将删除 2 个文件/);
    assert.ok(fs.existsSync(oldDoc) && fs.existsSync(oldDraft));
    const real = run(['clean', '--days', '30'], sb);
    assert.equal(real.code, 0, real.out);
    assert.ok(!fs.existsSync(oldDoc) && !fs.existsSync(oldDraft) && fs.existsSync(newDoc));
    const bad = run(['clean', '--days', 'abc'], sb);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /非负数字/);
  } finally { sb.cleanup(); }
});
