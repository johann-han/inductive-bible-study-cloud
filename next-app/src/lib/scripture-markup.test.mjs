import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PREVIEW_MARKUP_STORAGE_KEY,
  SCRIPTURE_MARKUP_TYPES,
  readPreviewMarkup,
  toggleVerseMarkup,
  writePreviewMarkup
} from './scripture-markup.mjs';

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

test('markup toggles are scoped by passage and verse and can be removed', () => {
  let markup = toggleVerseMarkup({}, 'Genesis|1', 1, 'key-word');
  markup = toggleVerseMarkup(markup, 'Genesis|1', 2, 'promise');
  markup = toggleVerseMarkup(markup, 'John|3', 16, 'promise');
  assert.deepEqual(markup['Genesis|1']['1'], ['key-word']);
  assert.deepEqual(markup['Genesis|1']['2'], ['promise']);
  assert.deepEqual(markup['John|3']['16'], ['promise']);
  markup = toggleVerseMarkup(markup, 'Genesis|1', 1, 'key-word');
  assert.equal(markup['Genesis|1']['1'], undefined);
});

test('only known markup types and positive verse numbers are persisted', () => {
  const storage = memoryStorage();
  const dirty = {
    'Genesis|1': { '1': ['key-word', 'unknown', 'key-word'], '0': ['command'], '-2': ['contrast'] },
    invalid: { '1': ['promise'] }
  };
  assert.equal(writePreviewMarkup(dirty, storage), true);
  const restored = readPreviewMarkup(storage);
  assert.deepEqual(restored['Genesis|1']['1'], ['key-word']);
  assert.equal(restored.invalid, undefined);
  assert.equal(SCRIPTURE_MARKUP_TYPES.length, 16);
});

test('relationship connector categories preserve the supplied functions and examples', () => {
  const relationshipTypes = SCRIPTURE_MARKUP_TYPES.filter(type => type.group === 'relationship');
  assert.equal(relationshipTypes.length, 10);
  const byLabel = Object.fromEntries(relationshipTypes.map(type => [type.label, type]));

  assert.equal(byLabel['Cause / Reason'].examples, 'Because, For this reason, Since, That');
  assert.equal(byLabel.Comparison.examples, 'As, Also, Just as, Like, Likewise, More, More than, So as, So also, Too');
  assert.equal(byLabel.Conditional.examples, 'If');
  assert.match(byLabel.Conditional.explanation, /condition/i);
  assert.equal(byLabel.Continuation.examples, 'And, Either, Neither, Nor, Or');
  assert.equal(byLabel.Contrast.examples, 'Although, But, Except, Even though, However, Much more, Nevertheless, Only, Otherwise, Whereas, Yet');
  assert.equal(byLabel.Emphasis.examples, 'Indeed, Only');
  assert.equal(byLabel.Explanation.examples, 'For, Now');
  assert.equal(byLabel['Location / Position'].examples, 'At, In, On, Over, Where, Wherever');
  assert.equal(byLabel['Purpose / Result'].examples, 'For this purpose, In order that, So that, That, Then, Therefore, Thus');
  assert.equal(byLabel.Time.examples, 'After, As, Before, Now, Then, Until, When, While');
  assert.ok(relationshipTypes.every(type => type.id.startsWith('relationship-')));
});

test('relationship categories can be saved on a verse and restored from browser storage', () => {
  const storage = memoryStorage();
  let markup = toggleVerseMarkup({}, 'Matthew|4', 4, 'relationship-purpose-result');
  markup = toggleVerseMarkup(markup, 'Matthew|4', 6, 'relationship-conditional');
  assert.equal(writePreviewMarkup(markup, storage), true);
  const restored = readPreviewMarkup(storage);
  assert.deepEqual(restored['Matthew|4']['4'], ['relationship-purpose-result']);
  assert.deepEqual(restored['Matthew|4']['6'], ['relationship-conditional']);
});

test('markup survives a preview reload using its dedicated storage key', () => {
  const storage = memoryStorage();
  const markup = toggleVerseMarkup({}, 'Romans|8', 28, 'promise');
  writePreviewMarkup(markup, storage);
  assert.deepEqual(readPreviewMarkup(storage)['Romans|8']['28'], ['promise']);
  assert.ok(storage.getItem(PREVIEW_MARKUP_STORAGE_KEY));
});

test('malformed storage is handled safely', () => {
  const storage = memoryStorage({ [PREVIEW_MARKUP_STORAGE_KEY]: '{broken' });
  assert.deepEqual(Object.keys(readPreviewMarkup(storage)), []);
});
