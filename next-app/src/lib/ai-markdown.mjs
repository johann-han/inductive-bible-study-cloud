const ARROW_GLYPHS = Object.freeze({
  to: '→',
  rightarrow: '→',
  longrightarrow: '⟶',
  leftarrow: '←',
  longleftarrow: '⟵',
  leftrightarrow: '↔',
  longleftrightarrow: '⟷',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  Leftrightarrow: '⇔',
  mapsto: '↦',
  longmapsto: '⟼',
  uparrow: '↑',
  downarrow: '↓',
  updownarrow: '↕'
});
const ARROW_COMMAND = /\$?\\{1,2}(longrightarrow|rightarrow|to|longleftarrow|leftarrow|leftrightarrow|longleftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|longmapsto|mapsto|uparrow|downarrow|updownarrow)\$?/g;

/** Convert common LaTeX arrow notation in AI prose and tables to readable symbols. */
export function normalizeAiArrowNotation(value) {
  return String(value ?? '').replace(ARROW_COMMAND, (_match, command) => ARROW_GLYPHS[command] || command);
}
