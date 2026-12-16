# Mermaid 图表示例

*answer-me-with-md 支持的五类图，以及每类该用在什么时候*

> date: 2026-12-16

这份文档本身就是 `amd render` 的产物：草稿里的五段 `mermaid` 代码块原样保留，校验只负责结构和语法底线。

## 什么时候用哪种图

选图只看要回答的问题：流程走向用 flowchart，状态流转用 stateDiagram-v2，多方交互用 sequenceDiagram，数据结构用 erDiagram，类型关系用 classDiagram。同一份文档里不重复用文字复述图里的内容。

## 流程图：什么时候该写文档

```mermaid
flowchart LR
  A[用户提问] --> B{回答是否复杂?}
  B -->|是| C[写 Markdown 草稿]
  B -->|否| D[直接回答]
  C --> E[amd render 校验]
  E -->|通过| F[保存并返回路径]
  E -->|不通过| G[列出全部错误]
  G --> C
```

## 状态图：草稿的一生

```mermaid
stateDiagram-v2
  [*] --> Draft: 写出草稿
  Draft --> Validated: 围栏与 Mermaid 校验通过
  Draft --> Rejected: 校验失败
  Rejected --> Draft: 修正后重试
  Validated --> Saved: 命名并落盘
  Saved --> [*]
```

## 时序图：一次生成文档的调用

```mermaid
sequenceDiagram
  participant U as 用户
  participant A as Agent
  participant C as amd CLI
  U->>A: 问题需要落成文档
  A->>C: render - (草稿走 stdin)
  alt 校验通过
    C-->>A: ✓ 路径 · 统计信息
    A-->>U: 给出文件路径
  else 校验失败
    C-->>A: ✗ 全部错误 + 草稿备份路径
    A-->>U: 说明问题并修正
  end
```

## ER 图：文档与图的关系

```mermaid
erDiagram
  DOCUMENT ||--o{ DIAGRAM : contains
  DOCUMENT {
    string title
    string file
  }
  DIAGRAM {
    string kind
    int lines
  }
```

## 类图：草稿解析出的对象

```mermaid
classDiagram
  class Draft {
    +string title
    +string slug
    +render()
  }
  class Diagram {
    +string kind
    +int startLine
  }
  Draft "1" --> "*" Diagram : contains
```

## 渲染说明

DSH 的 Markdown 预览和 GitHub 都能直接渲染这些 Mermaid 图。改动图时先跑 `amd check <草稿>`，确认通过后再 `amd render`。
