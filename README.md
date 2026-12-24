# answer-me-with-md

**把值得留存的回答写成一份 Markdown 文档，而不是让它淹没在聊天记录里。**

![npm](https://img.shields.io/npm/v/answer-me-with-md) ![DSH plugin](https://img.shields.io/badge/DSH-plugin-4B5563) ![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white) ![Output](https://img.shields.io/badge/output-Markdown-000000?logo=markdown&logoColor=white)

面向 DeepSeek Harness（DSH）的本地插件，思路来自 [answer-me-with-html](https://github.com/QingYunA/answer-me-with-html)。模型只负责写 Markdown 草稿（含 mermaid 图源码）；标题规范化、代码块与 mermaid 校验、文件名生成与落盘由随包附带的零依赖 CLI `amd` 完成。

## 为什么

- 复杂回答（对比、方案选型、排查过程、评审）在对话里又长又难回看；写成 `.md` 文件后可以用 DSH 原生 Markdown 预览反复查看。
- 不给模型增加格式负担：它写纯 Markdown，`amd render` 把它变成结构规范的文档。

## 特性

- **按需触发，不主动落盘**：从 1.3.0 起，只有用户明确要求文档类交付物（如“写成 md”“整理成文件”“导出报告”“写一份方案书或操作手册”）才调用技能产出 `.md`。普通问答、复杂长篇回答、对比、排查、评审、进度/结果汇报和代码改动说明都直接在对话里回答，不会仅因回答有多个小节或超过约 15 行就自动生成文件。
- **模型只写草稿**：H1 标题、斜体副标题、元信息行由 CLI 从 front matter 生成。
- **Mermaid 图生成规则**：SKILL.md 按信息形态选图（`flowchart` / `stateDiagram-v2` / `sequenceDiagram` / `erDiagram` / `classDiagram`），内置五类图的模板、节点写法与保守语法约定；DSH 预览、GitHub、VSCode、Typora 等可直接渲染成图。
- **草稿校验**：一次列出全部错误并带行号（`✗ L<line> ...`）：未闭合的代码围栏，mermaid 空图 / 图类型 / 方向错误，引号未闭合，`subgraph`/`alt`/`loop` 等块缺 `end`、`{}` 不配对，以及 `click`/`<script>`；`classDef`/`style` 给建议（`⚠`）不阻止落盘。stdin 草稿自动存到 `drafts/draft-<时间戳>.md`，修正后可重跑。
- **命名与防重**：按标题生成 slug，重名自动追加 `-2`、`-3`，不会悄悄覆盖旧文档。
- **零依赖 CLI**：单文件 Node 20+ 脚本，无第三方包。
- **输出位置可控**：`-o`、配置项 `outDir`、环境变量 `AM_MD_HOME` 与兜底目录。

## 工作原理

1. 用户明确要求文档类交付物时，DSH 加载 `answer-me-with-md` 技能。
2. 模型按约定写 Markdown 草稿，经 stdin 或文件传给 `amd render`。
3. CLI 解析可选 front matter，规范化标题与副标题，检查代码围栏与 mermaid 语法底线，确定文件路径并写入 UTF-8 文件。
4. 模型在回复里给出可点击的 Markdown 文件链接（`[打开<文档名>](<绝对路径，正斜杠>)`），在 DSH 中点击即可打开预览。

## 安装

需要：支持 `dsh.bundle.patch` 与 `@deepseek-ai/dsh-skill-filesystem` 的 DSH，以及 Node.js 20+。

### 从 npm 安装

包名 `answer-me-with-md`，同时提供 DSH 插件与 `amd` 命令：

1. 在 DSH profile 的 `package.json` 的 `dependencies` 中加入 `"answer-me-with-md": "^1.3.0"`，并在 `dsh.profile.bundles` 中加入 `"answer-me-with-md"`（或使用插件管理器的安装入口）。
2. 在 profile 目录执行 `pnpm install`（或 `npm install`）。
3. **完全退出并重启 DSH**。

想在终端直接使用 CLI，可另装全局命令：

```bash
npm install -g answer-me-with-md
amd --help
```

### 从源码 / 本地目录安装

把本仓库放到本地任意目录（例如 `E:/plugin-giyhub/answer-me-with-md`），然后在 DSH profile 的 `package.json` 中登记：

```jsonc
{
  "dependencies": {
    "answer-me-with-md": "link:E:/plugin-giyhub/answer-me-with-md"
  },
  "dsh": {
    "profile": {
      // 加进现有的 bundles 数组
      "bundles": ["…", "answer-me-with-md"]
    }
  }
}
```

在 profile 目录执行 `pnpm install`（pnpm 用 `link:`；npm 用 `file:`），然后**完全退出并重启 DSH**。

插件通过 `cordis.patch.yml` 挂载 `@deepseek-ai/dsh-skill-filesystem`，只暴露本包的 `skills/` 目录，提供名为 `answer-me-with-md` 的技能。

## 使用

对话中直接说：

- “把这个方案整理成 md”
- “写成文档保存下来”

插件只会在你明确提出这类要求时生成文件；如果只是问了一个复杂问题，回答会留在对话里。

想直接用 CLI：

```bash
# 从 stdin 读草稿；默认写到 <cwd>/.tmp/answers/<slug>.md
node skills/answer-me-with-md/scripts/amd.mjs render -

# 渲染文件并指定输出
node skills/answer-me-with-md/scripts/amd.mjs render draft.md -o out.md

# -o 传已有目录时，按 slug 在目录里命名
node skills/answer-me-with-md/scripts/amd.mjs render draft.md -o ./docs

# 覆盖已有文件
node skills/answer-me-with-md/scripts/amd.mjs render - --replace out.md

# 手动指定标题
node skills/answer-me-with-md/scripts/amd.mjs render - --title "发布说明"

# 只校验草稿，不写文件
node skills/answer-me-with-md/scripts/amd.mjs check draft.md

# 运行测试
node --test test/amd.test.mjs
```

### CLI 参考

| 命令 | 作用 |
| --- | --- |
| `amd render <file\|-> [-o <file\|dir>] [--title <标题>] [--replace <file>]` | 渲染并保存草稿；`-` 表示 stdin；`-o` 可给文件或已存在的目录 |
| `amd check <file\|->` | 只校验草稿（围栏与 mermaid），不写文件 |
| `amd clean [--days N] [--all] [--dry-run]` | 清理数据目录 `docs/` 与 `drafts/` 下的 `.md`，默认保留最近 30 天 |
| `amd config [show \| get <key> \| set <key> <value> \| reset [key]]` | 查看或修改设置，目前仅 `outDir` |
| `amd --help` / `amd --version` | 帮助与版本 |

`render` 的输出：

- `✓ <path>`：成功，文件已按 UTF-8 写入；下一行统计给出标题、表格、代码块和 mermaid 图数量。
- `✗ L<line> ...`：草稿有错，一次列出全部错误与行号，修正后重跑；stdin 草稿会保存到 `draft: <path>`。
- `⚠ L<line> ...`：建议项（如 `classDef` / `style`），文件已写入。

## 草稿格式

front matter 可选，位于草稿开头两个 `---` 之间：

| 键 | 作用 |
| --- | --- |
| `title` | H1 标题。缺省时取草稿里第一个 `#` 标题；再没有就写“文档” |
| `subtitle` | 副标题，输出为标题下的一行斜体 |
| `file` | 文件名（英文 slug）；标题不含英文字母时用它 |
| 其它键（`source`、`date`、`author` ...） | 合并为标题下的一行引用：`> source: … · date: …` |

正文约定：

- 第一段先给结论，之后每个 `##` 一节回答一个问题。
- 代码块写语言名（`` ```ts ``、`` ```bash ``）；命令给完整可复制的形式。
- 引用块用于注意点或结论提示，例如 `> **注意**：…`。
- 图片写成 `![说明](绝对路径)` 单独一行。
- 不写 `<script>`、内联 CSS、SVG；DSH 的 Markdown 预览不执行脚本。
- 流程图、状态图、时序图、ER 图、类图用 `mermaid` 代码块，由渲染器自动布局（DSH 预览、GitHub 等均已支持）；操作步骤或命令行仍用编号步骤和代码块。

### Mermaid 图

- 选型：流程 / 架构 / 分支 → `flowchart LR`；状态变化 → `stateDiagram-v2`；多角色往返 → `sequenceDiagram`；实体关系 → `erDiagram`；类与接口 → `classDiagram`。
- 生成规则与五类模板在 [skills/answer-me-with-md/SKILL.md](skills/answer-me-with-md/SKILL.md) 的“用 Mermaid 画图”一节：节点 ID 用英文、带符号的文字加双引号、判断出线写标签、一张图只回答一个问题（节点 ≤ 12）。
- `amd render` / `amd check` 校验：空图、图类型、方向、双引号配对、`subgraph`/`alt`/`loop`/`opt`/`par` 等块的 `end`、状态/类/ER 字段块的 `{}` 配对、`click` 与 `<script>`；`classDef` / `style` 仅提示。
- 完整可渲染示例：[examples/mermaid-gallery.md](examples/mermaid-gallery.md)。

## 输出位置

按优先级：

1. `-o <file>` / `--replace <file>`
2. 配置项 `outDir`
3. `<cwd>/.tmp/answers/<slug>.md`
4. 写不进去时兜底到 `~/.answer-me-with-md/docs/`

重名自动追加 `-2`、`-3`。数据目录（配置、`docs/`、`drafts/`）默认是 `~/.answer-me-with-md`，可用环境变量 `AM_MD_HOME` 整体移动。

```bash
node skills/answer-me-with-md/scripts/amd.mjs config set outDir "D:/docs/answers"
node skills/answer-me-with-md/scripts/amd.mjs config show
node skills/answer-me-with-md/scripts/amd.mjs clean --days 30 --dry-run
```

## 与 answer-me-with-html 的差异

| | answer-me-with-html | answer-me-with-md |
| --- | --- | --- |
| 输出 | 单文件 HTML | UTF-8 `.md` |
| 呈现 | 主题/暗色模式、交互卡片、SVG 自动布局、视频 | DSH 原生 Markdown 预览 |
| 图 | 自定义 flow/state/er/class 等块，由 `am` 计算 SVG 坐标 | Mermaid 代码块（五类基础图），由渲染器自动布局 |
| 打开方式 | 浏览器自动打开 | 返回可点击文件链接，在 DSH 中预览 |

保留：先写结论、结构化章节、表格、代码块、标题与元信息、按信息形态选图的思路，以及少说废话的写作规则。Mermaid 的生成模板与校验由本插件自己维护。

## 仓库结构

```
answer-me-with-md/
├── cordis.patch.yml              # DSH bundle patch：挂载 skill-filesystem 提供者
├── index.js                      # 宿主插件：注入“何时该用技能”的系统提示词
├── package.json                  # 包名 answer-me-with-md，bin: amd
├── LICENSE                       # MIT
├── examples/
│   └── mermaid-gallery.md        # 五类图的渲染示例（由 amd render 生成）
├── test/
│   ├── amd.test.mjs              # node --test 测试
│   └── guidance.test.mjs         # 触发时机回归测试
└── skills/answer-me-with-md/
    ├── SKILL.md                  # 技能说明、写作约定与 Mermaid 生成规则/模板
    └── scripts/amd.mjs           # 零依赖 CLI（render / check / clean / config）
```

## 致谢

- [answer-me-with-html](https://github.com/QingYunA/answer-me-with-html)：产出时机判断与写作规则的来源。
