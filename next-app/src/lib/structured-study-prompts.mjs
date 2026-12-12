/**
 * Insert a structured study prompt at the active textarea selection.
 * The selected text is replaced; text before and after the selection is preserved.
 */
export function insertStructuredPromptAtSelection(currentText, selectionStart, selectionEnd, promptText) {
  const source = typeof currentText === 'string' ? currentText : '';
  const prompt = typeof promptText === 'string'
    ? promptText.replace(/\r\n?/g, '\n').replace(/\n+$/, '')
    : '';

  const toIndex = (value, fallback) => Number.isFinite(value)
    ? Math.min(source.length, Math.max(0, Math.trunc(value)))
    : fallback;

  const start = toIndex(selectionStart, source.length);
  const end = Math.max(start, toIndex(selectionEnd, start));
  if (!prompt) return { value: source, caret: start };

  const before = source.slice(0, start);
  const after = source.slice(end);

  const leadingBreak = !before
    ? ''
    : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';

  // Keep at least one blank line between the inserted prompt and following text.
  // Reuse existing line breaks rather than creating excessive blank space.
  const trailingBreak = !after
    ? '\n\n'
    : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';

  const insertion = leadingBreak + prompt + trailingBreak;
  return {
    value: before + insertion + after,
    caret: before.length + insertion.length
  };
}
