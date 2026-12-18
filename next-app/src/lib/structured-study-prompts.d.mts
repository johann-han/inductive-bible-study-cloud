export interface StructuredPromptInsertion {
  value: string;
  /** Caret position immediately after the inserted prompt and its separating line breaks. */
  caret: number;
}
export function insertStructuredPromptAtSelection(
  currentText: string,
  selectionStart: number,
  selectionEnd: number,
  promptText: string
): StructuredPromptInsertion;
