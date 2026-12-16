#!/usr/bin/env node
// answer-me-with-md CLI — zero dependencies, Node 20+.
// Commands: render | clean | config | help | version

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

const VERSION = '1.0.0';
const CONFIG_KEYS = ['outDir'];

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

function findFenceErrors(lines) {
  let open = null;
  const mermaidErrors = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)/);
    if (!m) continue;
    const ch = m[1][0];
    if (!open) open = { char: ch, len: m[1].length, line: i + 1, info: (m[2] || '').toLowerCase() };
    else if (open.char === ch) {
      if (m[1].length >= open.len && !(m[2] || '').trim() && open.info === 'mermaid') {
        const err = checkMermaidBlock(lines, open.line, i + 1);
        if (err) mermaidErrors.push(err);
      }
      open = null;
    }
  }
  if (open) return [{ line: open.line, message: '未闭合的代码块（从此行开始）' }];
  return mermaidErrors;
}

function checkMermaidBlock(lines, openLine, closeLine) {
  let body = lines.slice(openLine, closeLine - 1).map((l) => l.trim()).filter(Boolean);
  if (!body.length) return { line: openLine, message: 'mermaid 图是空的' };
  if (body[0] === '---') {
    const end = body.indexOf('---', 1);
    if (end === -1) return { line: openLine + 1, message: 'mermaid 配置块缺少结束的 ---' };
    body = body.slice(end + 1);
    if (!body.length) return { line: openLine, message: 'mermaid 图缺少图类型声明' };
  }
  const types = /^(flowchart|graph|sequenceDiagram|stateDiagram(-v2)?|classDiagram(-v2)?|erDiagram|gantt|pie|timeline|mindmap|journey|gitGraph|quadrantChart|xychart-beta|requirementDiagram|C4(Context|Container|Component|Dynamic|Deployment)|block-beta|architecture-beta|packet-beta|kanban|radar-beta|sankey-beta|treemap-beta)\b/;
  if (!types.test(body[0])) return { line: openLine + 1, message: 'mermaid 首行应为图类型（如 flowchart LR、sequenceDiagram、stateDiagram-v2、erDiagram、classDiagram）' };
  return null;
}

function parseDraft(raw, flags) {
  const normalized = String(raw).replace(/^\uFEFF/, '');
  if (normalized.trim() === '') throw new UserError('草稿内容为空');
  const rawLines = normalized.split(/\r?\n/);

  const fenceErrors = findFenceErrors(rawLines);
  if (fenceErrors.length) throw new UserError(fenceErrors[0].message, fenceErrors[0].line);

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
  return { text, title, slug: slugify(meta.file) || slugify(title) || 'doc-' + stamp() };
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
    if (e instanceof UserError) {
      if (e.line) console.log('✗ L' + e.line + ' ' + e.message);
      else console.log('✗ ' + e.message);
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
  let explicitTarget = false;

  if (flags.replace) {
    outPath = path.resolve(expandHome(flags.replace));
    explicitTarget = true;
  } else if (flags.output) {
    const o = path.resolve(expandHome(flags.output));
    outPath = fs.existsSync(o) && fs.statSync(o).isDirectory() ? path.join(o, draft.slug + '.md') : o;
    explicitTarget = true;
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
  console.log('  ' + s.lines + ' 行 · ' + s.headings + ' 个标题 · ' + s.tables + ' 个表格 · ' + s.code + ' 段代码');
  void explicitTarget;
  return 0;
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
