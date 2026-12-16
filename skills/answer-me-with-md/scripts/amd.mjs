#!/usr/bin/env node
// answer-me-with-md CLI — zero dependencies, Node 20+.
// Commands: render | check | clean | config | help | version

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const VERSION = readVersion();
const CONFIG_KEYS = ['outDir'];

function readVersion() {
  try {
    return JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

class DraftErrors extends Error {
  constructor(items) {
    super(items[0].message);
    this.items = items;
  }
}

function printDraftErrors(e) {
  if (e instanceof DraftErrors) {
    for (const it of e.items) console.log(it.line ? '\u2717 L' + it.line + ' ' + it.message : '\u2717 ' + it.message);
    return true;
  }
  if (e instanceof UserError) {
    console.log(e.line ? '\u2717 L' + e.line + ' ' + e.message : '\u2717 ' + e.message);
    return true;
  }
  return false;
}

class UserError extends Error {
  constructor(message, line) {
    super(message);
    this.line = line;
  }
}

function dataDir() {
  const env = process.env.AM_MD_HOME;
  return env && env.trim() ? path.resolve(env.trim()) : path.join(os.homedir(), '.answer-me-with-md');
}

function configPath() {
  return path.join(dataDir(), 'config.json');
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveConfig(cfg) {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2) + '\n', 'utf8');
}

function expandHome(p) {
  const s = String(p);
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) return path.join(os.homedir(), s.slice(2));
  return s;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

function slugify(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

function parseArgv(argv) {
  const flags = {};
  const rest = [];
  const valueFlags = new Set(['-o', '--output', '--title', '--replace', '--days']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      rest.push(...argv.slice(i + 1));
      break;
    }
    if (valueFlags.has(a)) {
      const v = argv[i + 1];
      if (v === undefined) throw new UserError('选项 ' + a + ' 缺少值');
      i++;
      if (a === '-o' || a === '--output') flags.output = v;
      else if (a === '--title') flags.title = v;
      else if (a === '--replace') flags.replace = v;
      else if (a === '--days') flags.days = v;
    } else if (a === '--help' || a === '-h') flags.help = true;
    else if (a === '--version' || a === '-v') flags.version = true;
    else if (a === '--all') flags.all = true;
    else if (a === '--dry-run') flags.dryRun = true;
    else if (a === '-') rest.push(a);
    else if (a.startsWith('-')) throw new UserError('未知选项 ' + a);
    else rest.push(a);
  }
  return { flags, rest };
}

function splitFrontMatter(lines) {
  const meta = {};
  if (!lines.length || lines[0].trim() !== '---') return { meta, bodyLines: lines };
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end === -1) return { meta, bodyLines: lines };
  for (let i = 1; i < end; i++) {
    const m = lines[i].match(/^([A-Za-z][\w-]*)\s*:\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    meta[m[1].toLowerCase()] = v;
  }
  return { meta, bodyLines: lines.slice(end + 1) };
}

const MERMAID_TYPES = [
  'flowchart', 'graph', 'sequenceDiagram', 'stateDiagram-v2', 'stateDiagram', 'classDiagram-v2', 'classDiagram', 'erDiagram',
  'gantt', 'pie', 'timeline', 'mindmap', 'journey', 'gitGraph', 'quadrantChart', 'xychart-beta', 'requirementDiagram',
  'block-beta', 'architecture-beta', 'packet-beta', 'kanban', 'radar-beta', 'sankey-beta', 'treemap-beta',
];
const C4_TYPE = /^C4(Context|Container|Component|Dynamic|Deployment)$/;
const BRACED_TYPES = new Set(['stateDiagram-v2', 'stateDiagram', 'classDiagram', 'classDiagram-v2', 'erDiagram']);

function stripQuoted(text) {
  return text.replace(/"(?:[^"\\]|\\.)*"/g, '');
}

function scanCodeBlocks(lines) {
  const errors = [];
  const warnings = [];
  let diagrams = 0;
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s{0,3}(\x60{3,}|~{3,})(.*)$/);
    if (!m) continue;
    const marks = m[1];
    const tail = m[2];
    const ch = marks[0];
    if (!open) {
      if (ch === '\x60' && tail.includes('\x60')) continue;
      open = { ch, len: marks.length, line: i + 1, info: tail.trim().split(/\s+/)[0].toLowerCase() };
      continue;
    }
    if (ch === open.ch && marks.length >= open.len && tail.trim() === '') {
      if (open.info === 'mermaid') {
        const res = checkMermaidBlock(lines, open.line, i + 1);
        errors.push(...res.errors);
        warnings.push(...res.warnings);
        diagrams++;
      }
      open = null;
    }
  }
  if (open) errors.push({ line: open.line, message: '未闭合的代码块（从此行开始）' });
  errors.sort((a, b) => a.line - b.line);
  warnings.sort((a, b) => a.line - b.line);
  return { errors, warnings, diagrams };
}

function checkMermaidBlock(lines, openLine, closeLine) {
  const errors = [];
  const warnings = [];
  const body = [];
  for (let i = openLine; i < closeLine - 1; i++) body.push({ line: i + 1, text: lines[i] });
  const nonEmpty = body.filter((x) => x.text.trim() !== '');
  if (!nonEmpty.length) return { errors: [{ line: openLine, message: 'mermaid 图是空的' }], warnings };
  let start = 0;
  if (nonEmpty[0].text.trim() === '---') {
    const end = nonEmpty.findIndex((x, k) => k > 0 && x.text.trim() === '---');
    if (end === -1) return { errors: [{ line: nonEmpty[0].line, message: 'mermaid 配置块缺少结束的 ---' }], warnings };
    start = end + 1;
  }
  const rest = nonEmpty.slice(start);
  if (!rest.length) return { errors: [{ line: openLine + 1, message: 'mermaid 图缺少图类型声明' }], warnings };
  const head = rest[0];
  const hm = head.text.trim().match(/^([A-Za-z][\w-]*)(?:\s+(.*))?$/);
  const type = hm ? hm[1] : '';
  if (!hm || !(MERMAID_TYPES.includes(type) || C4_TYPE.test(type))) {
    return { errors: [{ line: head.line, message: 'mermaid 首行应为图类型（如 flowchart LR、sequenceDiagram、stateDiagram-v2、erDiagram、classDiagram）' }], warnings };
  }
  if ((type === 'flowchart' || type === 'graph') && hm[2] && hm[2].trim() && !/^(LR|RL|TB|TD|BT)$/.test(hm[2].trim())) {
    errors.push({ line: head.line, message: 'mermaid 方向只能是 LR / RL / TB / TD / BT' });
  }

  const isFlow = type === 'flowchart' || type === 'graph';
  const isSeq = type === 'sequenceDiagram';
  const isEr = type === 'erDiagram';
  const braced = BRACED_TYPES.has(type);
  let subgraphs = 0;
  let subgraphLine = 0;
  const seqStack = [];
  let braceDepth = 0;
  let firstOpenBrace = 0;

  for (const { line, text } of rest.slice(1)) {
    const raw = text.trim();
    if (!raw || raw.startsWith('%%')) continue;
    if ((raw.match(/(?<!\\)"/g) || []).length % 2) errors.push({ line, message: 'mermaid 双引号未闭合' });
    if (/^click\b/.test(raw)) errors.push({ line, message: 'mermaid 不要使用 click 交互指令' });
    if (/<script\b/i.test(raw)) errors.push({ line, message: 'mermaid 不要写 <script>' });
    if (/^(classDef|style)\b/.test(raw)) warnings.push({ line, message: '建议去掉 ' + raw.split(/\s+/)[0] + ' 样式，各渲染器兼容性不一致' });

    const bare = stripQuoted(raw);
    if (isFlow) {
      if (/^subgraph\b/.test(bare)) {
        if (subgraphs > 0) errors.push({ line, message: 'mermaid 不要嵌套 subgraph' });
        subgraphs++;
        if (!subgraphLine) subgraphLine = line;
      } else if (/^end\s*$/.test(bare)) {
        if (subgraphs > 0) subgraphs--;
        else errors.push({ line, message: 'end 是 flowchart 的保留字：多余的 end，或把节点改名为 End' });
      }
    }
    if (isSeq) {
      const bm = bare.match(/^(alt|loop|opt|par|critical|break|rect|box)\b/);
      if (bm) seqStack.push({ line, kw: bm[1] });
      else if (/^end\s*$/.test(bare)) {
        if (seqStack.length) seqStack.pop();
        else errors.push({ line, message: '多余的 end（没有对应的 alt/loop/opt 等块）' });
      }
    }
    if (braced && !(isEr && /--|\.\./.test(raw))) {
      for (const ch of bare) {
        if (ch === '{') {
          if (braceDepth === 0) firstOpenBrace = line;
          braceDepth++;
        } else if (ch === '}') {
          braceDepth--;
          if (braceDepth < 0) {
            errors.push({ line, message: '多余的 }' });
            braceDepth = 0;
          }
        }
      }
    }
  }

  if (isFlow && subgraphs > 0) errors.push({ line: subgraphLine, message: 'subgraph 缺少对应的 end' });
  for (const s of seqStack) errors.push({ line: s.line, message: s.kw + ' 缺少对应的 end' });
  if (braceDepth > 0) errors.push({ line: firstOpenBrace, message: '缺少对应的 }' });
  return { errors, warnings };
}

function parseDraft(raw, flags) {
  const normalized = String(raw).replace(/^\uFEFF/, '');
  if (normalized.trim() === '') throw new UserError('草稿内容为空');
  const rawLines = normalized.split(/\r?\n/);

  const scan = scanCodeBlocks(rawLines);
  if (scan.errors.length) throw new DraftErrors(scan.errors);

  const { meta, bodyLines } = splitFrontMatter(rawLines);
  let lines = bodyLines.slice();
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();

  const h1Index = lines.findIndex((l) => /^#\s+\S/.test(l));
  const titleFlag = flags.title !== undefined ? String(flags.title).trim() : '';
  const metaTitle = (meta.title || '').trim();
  let title;
  if (titleFlag || metaTitle) title = titleFlag || metaTitle;
  else if (h1Index >= 0) title = lines[h1Index].replace(/^#\s+/, '').trim();
  else title = (meta.file || '').trim() || '文档';

  let contentLines = lines;
  if (h1Index >= 0) contentLines = lines.slice(0, h1Index).concat(lines.slice(h1Index + 1));
  while (contentLines.length && contentLines[0].trim() === '') contentLines.shift();

  const subtitle = (meta.subtitle || '').trim();
  const extras = Object.entries(meta).filter(([k]) => !['title', 'subtitle', 'file', 'lang'].includes(k));

  const head = ['# ' + title];
  if (subtitle) head.push('', '*' + subtitle + '*');
  if (extras.length) head.push('', '> ' + extras.map(([k, v]) => k + ': ' + v).join(' · '));
  head.push('');

  const merged = head.concat(contentLines);
  const collapsed = [];
  let blanks = 0;
  for (const l of merged) {
    if (l.trim() === '') {
      blanks++;
      if (blanks > 2) continue;
    } else blanks = 0;
    collapsed.push(l);
  }
  while (collapsed.length && collapsed[collapsed.length - 1].trim() === '') collapsed.pop();

  const text = collapsed.join('\n') + '\n';
  return { text, title, slug: slugify(meta.file) || slugify(title) || 'doc-' + stamp(), diagrams: scan.diagrams, warnings: scan.warnings };
}

function docStats(text) {
  const lines = text.split('\n');
  const headings = lines.filter((l) => /^#{1,6}\s+\S/.test(l)).length;
  let tables = 0;
  let inTable = false;
  for (const l of lines) {
    const t = /^\s*\|.*\|\s*$/.test(l);
    if (t && !inTable) tables++;
    inTable = t;
  }
  const fences = lines.filter((l) => /^\s{0,3}(`{3,}|~{3,})/.test(l)).length;
  const contentLines = lines.length - (lines[lines.length - 1] === '' ? 1 : 0);
  return { lines: contentLines, headings, tables, code: Math.floor(fences / 2) };
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

function ensureWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function pickDefaultDir(cfg) {
  const configured = typeof cfg.outDir === 'string' && cfg.outDir.trim() ? path.resolve(expandHome(cfg.outDir.trim())) : '';
  const candidates = [];
  if (configured) candidates.push(configured);
  else candidates.push(path.join(process.cwd(), '.tmp', 'answers'));
  candidates.push(path.join(dataDir(), 'docs'), path.join(os.tmpdir(), 'answer-me-with-md'));
  for (const dir of candidates) if (ensureWritableDir(dir)) return dir;
  throw new UserError('无法写入输出目录：' + candidates.join(' / '));
}

async function cmdRender(argv) {
  const { flags, rest } = parseArgv(argv);
  if (flags.help) {
    printHelp();
    return 0;
  }
  const input = rest[0];
  const fromStdin = input === undefined || input === '-';
  if (rest.length > 1) throw new UserError('render 只接受一个输入（文件路径或 -）');

  let raw;
  if (fromStdin) raw = await readStdin();
  else {
    try {
      raw = fs.readFileSync(path.resolve(expandHome(input)), 'utf8');
    } catch {
      throw new UserError('无法读取草稿文件：' + input);
    }
  }

  let draft;
  try {
    draft = parseDraft(raw, flags);
  } catch (e) {
    if (e instanceof DraftErrors || e instanceof UserError) {
      printDraftErrors(e);
      if (fromStdin) {
        try {
          const draftDir = path.join(dataDir(), 'drafts');
          fs.mkdirSync(draftDir, { recursive: true });
          const draftFile = path.join(draftDir, 'draft-' + stamp() + '.md');
          fs.writeFileSync(draftFile, String(raw), 'utf8');
          console.log('  draft: ' + draftFile);
        } catch {}
      }
      return 1;
    }
    throw e;
  }

  const cfg = loadConfig();
  let outPath;

  if (flags.replace) {
    outPath = path.resolve(expandHome(flags.replace));
  } else if (flags.output) {
    const o = path.resolve(expandHome(flags.output));
    outPath = fs.existsSync(o) && fs.statSync(o).isDirectory() ? path.join(o, draft.slug + '.md') : o;
  } else {
    outPath = path.join(pickDefaultDir(cfg), draft.slug + '.md');
    if (fs.existsSync(outPath)) {
      const base = outPath.replace(/.md$/i, '');
      let n = 2;
      while (fs.existsSync(base + '-' + n + '.md')) n++;
      outPath = base + '-' + n + '.md';
    }
  }

  if (!/\.md$/i.test(outPath)) outPath += '.md';
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, draft.text, 'utf8');

  const s = docStats(draft.text);
  console.log('✓ ' + outPath);
  console.log('  ' + s.lines + ' 行 · ' + s.headings + ' 个标题 · ' + s.tables + ' 个表格 · ' + s.code + ' 段代码' + (draft.diagrams ? ' · ' + draft.diagrams + ' 张图' : ''));
  for (const w of draft.warnings) console.log('⚠ L' + w.line + ' ' + w.message);
  return 0;
}

async function cmdCheck(argv) {
  const { flags, rest } = parseArgv(argv);
  if (flags.help) {
    console.log('用法: amd check <file|->');
    return 0;
  }
  if (!rest.length) throw new UserError('check 需要一个输入（文件路径或 -）');
  if (rest.length > 1) throw new UserError('check 只接受一个输入（文件路径或 -）');
  const input = rest[0];
  let raw;
  if (input === '-') raw = await readStdin();
  else {
    try {
      raw = fs.readFileSync(path.resolve(expandHome(input)), 'utf8');
    } catch {
      throw new UserError('无法读取草稿文件：' + input);
    }
  }
  try {
    const draft = parseDraft(raw, {});
    const s = docStats(draft.text);
    for (const w of draft.warnings) console.log('⚠ L' + w.line + ' ' + w.message);
    console.log('✓ 草稿有效 · ' + s.lines + ' 行 · ' + s.headings + ' 个标题' + (draft.diagrams ? ' · ' + draft.diagrams + ' 张图' : ''));
    return 0;
  } catch (e) {
    if (e instanceof DraftErrors || e instanceof UserError) {
      printDraftErrors(e);
      return 1;
    }
    throw e;
  }
}

function cmdClean(argv) {
  const { flags } = parseArgv(argv);
  if (flags.help) {
    console.log('用法: amd clean [--days N] [--all] [--dry-run]');
    return 0;
  }
  const all = !!flags.all;
  const days = flags.days !== undefined ? Number(flags.days) : 30;
  if (!all && (!Number.isFinite(days) || days < 0)) throw new UserError('--days 需要一个非负数字');
  const root = dataDir();
  const dirs = [path.join(root, 'docs'), path.join(root, 'drafts')];
  const cutoff = Date.now() - days * 86400000;
  let removed = 0;
  let kept = 0;
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!name.toLowerCase().endsWith('.md')) continue;
      const p = path.join(dir, name);
      let st;
      try {
        st = fs.statSync(p);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      if (all || st.mtimeMs < cutoff) {
        if (flags.dryRun) {
          console.log('- ' + p);
          removed++;
        } else {
          try {
            fs.unlinkSync(p);
            removed++;
          } catch {}
        }
      } else kept++;
    }
  }
  console.log((flags.dryRun ? '将删除 ' : '已删除 ') + removed + ' 个文件（保留 ' + kept + ' 个）');
  return 0;
}

function cmdConfig(argv) {
  const { rest } = parseArgv(argv);
  const sub = rest[0] || 'show';
  const cfg = loadConfig();
  if (sub === 'show') {
    console.log('dataDir: ' + dataDir());
    console.log('outDir: ' + (cfg.outDir || '（默认：<cwd>/.tmp/answers）'));
    return 0;
  }
  if (sub === 'get') {
    const key = rest[1];
    if (!CONFIG_KEYS.includes(key)) throw new UserError('未知配置项：' + key);
    console.log(cfg[key] || '');
    return 0;
  }
  if (sub === 'set') {
    const key = rest[1];
    const value = rest.slice(2).join(' ');
    if (!CONFIG_KEYS.includes(key)) throw new UserError('未知配置项：' + key + '（可用：' + CONFIG_KEYS.join(', ') + '）');
    if (!value.trim()) delete cfg[key];
    else if (key === 'outDir') {
      const dir = path.resolve(expandHome(value.trim()));
      if (!ensureWritableDir(dir)) throw new UserError('无法写入目录：' + dir);
      cfg.outDir = dir;
    } else cfg[key] = value.trim();
    saveConfig(cfg);
    console.log('已保存 ' + key + ' = ' + (cfg[key] || '（默认）'));
    return 0;
  }
  if (sub === 'reset') {
    const key = rest[1];
    if (key) {
      if (!CONFIG_KEYS.includes(key)) throw new UserError('未知配置项：' + key);
      delete cfg[key];
    } else {
      for (const k of Object.keys(cfg)) delete cfg[k];
    }
    saveConfig(cfg);
    console.log('已重置');
    return 0;
  }
  throw new UserError('未知子命令：config ' + sub);
}

function printHelp() {
  console.log('answer-me-with-md ' + VERSION + ' — 把 Markdown 草稿规范化并保存成 .md 文档');
  console.log('');
  console.log('用法:');
  console.log('  amd render <file|-> [-o <file>] [--title <标题>] [--replace <file>]');
  console.log('                                渲染并保存草稿；- 表示从 stdin 读取');
  console.log('  amd check <file|->');
  console.log('                                只校验草稿（围栏与 mermaid），不落盘');
  console.log('  amd clean [--days 30] [--all] [--dry-run]');
  console.log('                                清理数据目录 docs/ 与 drafts/ 下的 .md');
  console.log('  amd config [show | get <key> | set <key> <value> | reset [key]]');
  console.log('                                查看或修改设置（outDir）');
  console.log('  amd --version | --help');
  console.log('');
  console.log('说明:');
  console.log('  -o 是输出文件路径（不是目录）；默认写到 <cwd>/.tmp/answers/<slug>.md，');
  console.log('  写不进去时落到 ~/.answer-me-with-md/docs/。');
  console.log('  环境变量 AM_MD_HOME 可整体移动数据目录。');
}

async function main() {
  const argv = process.argv.slice(2);
  if (!argv.length) {
    printHelp();
    return 0;
  }
  if (argv[0] === '--help' || argv[0] === '-h' || argv[0] === 'help') {
    printHelp();
    return 0;
  }
  if (argv[0] === '--version' || argv[0] === '-v' || argv[0] === 'version') {
    console.log('answer-me-with-md ' + VERSION);
    return 0;
  }
  const cmd = argv[0];
  const rest = argv.slice(1);
  if (cmd === 'render') return await cmdRender(rest);
  if (cmd === 'check') return await cmdCheck(rest);
  if (cmd === 'clean') return cmdClean(rest);
  if (cmd === 'config') return cmdConfig(rest);
  throw new UserError('未知命令：' + cmd + '（运行 amd --help）');
}

try {
  const code = await main();
  process.exit(code);
} catch (e) {
  if (e instanceof UserError) {
    console.log('✗ ' + e.message);
    process.exit(1);
  }
  console.log('✗ ' + (e && e.stack ? e.stack : e));
  process.exit(1);
}
