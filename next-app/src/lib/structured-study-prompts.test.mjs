import test from 'node:test';
import assert from 'node:assert/strict';
import { insertStructuredPromptAtSelection } from './structured-study-prompts.mjs';

const prompt = 'Repeated words and phrases:\\nGuiding question: Which words recur?';

test('inserts a prompt at the cursor and preserves text on both sides', () => {
  const source = 'First observation\\n\\nSecond observation';
  const cursor = 'First observation\\n\\n'.length;
  const result = insertStructuredPromptAtSelection(source, cursor, cursor, prompt);

  assert.equal(
    result.value,
    'First observation\\n\\n' + prompt + '\\n\\nSecond observation'
  );
  assert.equal(result.caret, ('First observation\\n\\n' + prompt + '\\n\\n').length);
});

test('replaces selected text with a prompt while preserving surrounding notes', () => {
  const source = 'Before REMOVE THIS After';
  const start = source.indexOf('REMOVE THIS');
  const end = start + 'REMOVE THIS'.length;
  const result = insertStructuredPromptAtSelection(source, start, end, prompt);

  assert.equal(result.value, 'Before\\n\\n' + prompt + '\\n\\n After');
});

test('inserts at the end when the caret is at the end of the note', () => {
  const result = insertStructuredPromptAtSelection('Existing note', 13, 13, prompt);
  assert.equal(result.value, 'Existing note\\n\\n' + prompt + '\\n\\n');
});

test('uses real paragraph breaks and reuses existing line breaks around the cursor', () => {
  const source = 'Before\\nAfter';
  const cursor = 'Before\\n'.length;
  const result = insertStructuredPromptAtSelection(source, cursor, cursor, prompt);

  assert.equal(result.value, 'Before\\n\\n' + prompt + '\\n\\nAfter');
  assert.equal(result.value.includes('\\\\n'), false);
});

test('clamps invalid selection positions safely', () => {
  const result = insertStructuredPromptAtSelection('Note', 500, -5, prompt);
  assert.equal(result.value, 'Note\\n\\n' + prompt + '\\n\\n');
});
