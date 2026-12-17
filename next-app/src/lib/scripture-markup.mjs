import { getWorkspaceStorage } from './workspace-storage.mjs';

export const PREVIEW_MARKUP_STORAGE_KEY = 'ibs-next-generation-preview-scripture-markup-v1';

export const SCRIPTURE_MARKUP_TYPES = Object.freeze([
  { id: 'key-word', label: 'Key word', symbol: 'KW', group: 'observation' },
  { id: 'repeated-idea', label: 'Repeated idea', symbol: 'REP', group: 'observation' },
  { id: 'contrast', label: 'Contrast', symbol: '≠', group: 'observation' },
  { id: 'command', label: 'Command', symbol: '!', group: 'observation' },
  { id: 'promise', label: 'Promise', symbol: '★', group: 'observation' },
  { id: 'question', label: 'Question', symbol: '?', group: 'observation' },
  { id: 'relationship-cause-reason', label: 'Cause / Reason', symbol: 'WHY', group: 'relationship', examples: 'Because, For this reason, Since, That' },
  { id: 'relationship-comparison', label: 'Comparison', symbol: 'SIM', group: 'relationship', examples: 'As, Also, Just as, Like, Likewise, More, More than, So as, So also, Too' },
  { id: 'relationship-conditional', label: 'Conditional', symbol: 'IF', group: 'relationship', examples: 'If', explanation: 'If introduces a condition. Identify what must be true and the result or consequence that depends on it.' },
  { id: 'relationship-continuation', label: 'Continuation', symbol: 'AND', group: 'relationship', examples: 'And, Either, Neither, Nor, Or' },
  { id: 'relationship-contrast', label: 'Contrast', symbol: 'BUT', group: 'relationship', examples: 'Although, But, Except, Even though, However, Much more, Nevertheless, Only, Otherwise, Whereas, Yet' },
  { id: 'relationship-emphasis', label: 'Emphasis', symbol: 'EM', group: 'relationship', examples: 'Indeed, Only' },
  { id: 'relationship-explanation', label: 'Explanation', symbol: 'EX', group: 'relationship', examples: 'For, Now' },
  { id: 'relationship-location-position', label: 'Location / Position', symbol: 'LOC', group: 'relationship', examples: 'At, In, On, Over, Where, Wherever' },
  { id: 'relationship-purpose-result', label: 'Purpose / Result', symbol: 'SO', group: 'relationship', examples: 'For this purpose, In order that, So that, That, Then, Therefore, Thus' },
  { id: 'relationship-time', label: 'Time', symbol: 'WHEN', group: 'relationship', examples: 'After, As, Before, Now, Then, Until, When, While' }
]);

function normalizeMarkup(input) {
  const result = Object.create(null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
  Object.entries(input).forEach(([passage, verses]) => {
    if (typeof passage !== 'string' || !/^.+\|\d+$/.test(passage) || !verses || typeof verses !== 'object' || Array.isArray(verses)) return;
    const cleanVerses = Object.create(null);
    Object.entries(verses).forEach(([verse, tags]) => {
      const number = Number(verse);
      if (!Number.isInteger(number) || number < 1 || !Array.isArray(tags)) return;
      const valid = Array.from(new Set(tags.filter(tag => SCRIPTURE_MARKUP_TYPES.some(type => type.id === tag))));
      if (valid.length) cleanVerses[String(number)] = valid;
    });
    if (Object.keys(cleanVerses).length) result[passage] = cleanVerses;
  });
  return result;
}

export function readPreviewMarkup(storage) {
  try {
    const target = storage || (typeof window !== 'undefined' ? getWorkspaceStorage() : null);
    if (!target) return Object.create(null);
    return normalizeMarkup(JSON.parse(target.getItem(PREVIEW_MARKUP_STORAGE_KEY) || 'null'));
  } catch (_) {
    return Object.create(null);
  }
}

export function writePreviewMarkup(markup, storage) {
  try {
    const target = storage || (typeof window !== 'undefined' ? getWorkspaceStorage() : null);
    if (!target) return false;
    target.setItem(PREVIEW_MARKUP_STORAGE_KEY, JSON.stringify(normalizeMarkup(markup)));
    return true;
  } catch (_) {
    return false;
  }
}

export function toggleVerseMarkup(markup, passageKey, verse, tag) {
  if (!SCRIPTURE_MARKUP_TYPES.some(type => type.id === tag)) return markup;
  const current = normalizeMarkup(markup);
  const verses = { ...(current[passageKey] || {}) };
  const tags = new Set(verses[String(verse)] || []);
  if (tags.has(tag)) tags.delete(tag); else tags.add(tag);
  if (tags.size) verses[String(verse)] = Array.from(tags);
  else delete verses[String(verse)];
  if (Object.keys(verses).length) current[passageKey] = verses;
  else delete current[passageKey];
  return current;
}
