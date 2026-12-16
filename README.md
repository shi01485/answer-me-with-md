# answer-me-with-md

本地 DSH 插件：仿照 [answer-me-with-html](https://github.com/QingYunA/answer-me-with-html) 的逻辑，把回答写成一份 Markdown 文档并保存到磁盘。

- 包名 `@local/answer-me-with-md`，通过 `dsh.bundle.patch` 挂载 `@deepseek-ai/dsh-skill-filesystem`，只暴露本包的 `skills/` 目录。
- 技能 `answer-me-with-md`：模型写 Markdown 草稿，CLI 负责标题、front matter、代码块校验、文件名和落盘。
- CLI `skills/answer-me-with-md/scripts/amd.mjs`：零依赖，Node 20+。

## 命令

```bash
node skills/answer-me-with-md/scripts/amd.mjs render -        # 从 stdin 读草稿，默认写到 <cwd>/.tmp/answers/<slug>.md
node skills/answer-me-with-md/scripts/amd.mjs render draft.md -o out.md
node skills/answer-me-with-md/scripts/amd.mjs clean --days 30 --dry-run
node skills/answer-me-with-md/scripts/amd.mjs config [set outDir <dir>]
```

## 与 HTML 版的差异

保留：先写结论、结构化章节、表格、代码块、标题/元信息。
去掉：主题/暗色模式、SVG 自动布局流程图、交互卡片、视频、浏览器自动打开。
输出：UTF-8 的 `.md` 文件，用 DSH 原生 Markdown 预览查看。

源码目录：`E:/plugin-giyhub/answer-me-with-md`。安装接线在 `C:/Users/Administrator/.dsh/profiles/desktop`：`package.json` 的依赖与 `dsh.profile.bundles` 加 `@local/answer-me-with-md`，`node_modules/@local/answer-me-with-md` 指向本目录；工作区的 `answer-me-with-md` 是指向本目录的 junction。接线后需完全退出并重启 DSH 才会加载。
