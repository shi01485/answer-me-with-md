import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply } from '../index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKILL = fs.readFileSync(path.join(ROOT, 'skills', 'answer-me-with-md', 'SKILL.md'), 'utf8');

function guidanceText() {
  let captured = '';
  const ctx = {
    effect(factory) {
      factory();
    },
    systemPrompt: {
      section(section) {
        captured = section.text;
        return () => {};
      },
    },
  };
  apply(ctx);
  return captured;
}

test('system prompt defaults to answering in chat unless a document is requested', () => {
  const text = guidanceText();
  assert.match(text, /默认直接在对话里回答，不要自动产出文档/);
  assert.match(text, /仅当用户明确要求文档类交付物时才调用该技能/);
  assert.match(text, /拿不准就直接回答；除非用户明确要文档，否则不要调用 answer-me-with-md/);
  assert.doesNotMatch(text, /不确定时倾向产出文档/);
});

test('skill description is demand-driven rather than proactive', () => {
  const description = SKILL.match(/^---\n[\s\S]*?\ndescription:[^\n]*\n([\s\S]*?)\n---/m)?.[1] ?? '';
  assert.match(description, /only when the user explicitly asks/);
  assert.doesNotMatch(description, /EVERY session/i);
  assert.doesNotMatch(description, /2\+ sections|15\+ lines/);
});

test('skill workflow keeps ordinary answers in the conversation', () => {
  assert.match(SKILL, /\*\*默认不产出：直接在对话里回答。\*\*/);
  assert.match(SKILL, /拿不准时按“不需要文档”处理/);
  assert.doesNotMatch(SKILL, /不确定时倾向产出/);
});
