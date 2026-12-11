const STRONG_REFERENCE_PATTERN = /(^|[^A-Za-z0-9])([GH])\s*0*(\d{1,5})([A-Z]?)(?=$|[^A-Za-z0-9])/gi;

function normalizeReference(prefix, digits) {
  const number = Number(digits);
  if (!Number.isInteger(number) || number <= 0 || number > 99999) return null;
  // Preserve source-supplied leading zeros. STEP/STEPBible data may use
  // five-character identifiers such as H03068; stripping zeros can make
  // an otherwise valid source key fail to resolve.
  return prefix.toUpperCase() + String(digits).padStart(4, '0');
}

function canonicalReferenceKey(value) {
  const match = String(value || '').trim().toUpperCase().replace(/\s+/g, '').match(/^([GH])0*(\d{1,5})[A-Z]?$/);
  if (!match) return null;
  const number = Number(match[2]);
  return Number.isInteger(number) && number > 0 && number <= 99999
    ? match[1] + String(number).padStart(4, '0')
    : null;
}

function collectReferenceMatches(definition, currentId) {
  const text = String(definition || '');
  const current = canonicalReferenceKey(currentId);
  const matches = [];
  STRONG_REFERENCE_PATTERN.lastIndex = 0;
  let match;
  while ((match = STRONG_REFERENCE_PATTERN.exec(text)) !== null) {
    const id = normalizeReference(match[2], match[3]);
    if (!id || canonicalReferenceKey(id) === current) continue;
    const start = match.index + match[1].length;
    const end = match.index + match[0].length;
    matches.push({ id, start, end });
  }
  return matches;
}

/**
 * Return Strong's identifiers explicitly cited in lexicon definitions.
 * The function deliberately does not guess a Strong's number from an
 * untagged Greek/Hebrew spelling.
 */
export function extractLexiconStrongReferences(senses, currentId) {
  if (!Array.isArray(senses)) return [];
  const seen = new Set();
  const results = [];
  for (const sense of senses) {
    const definition = sense && typeof sense.definition === 'string' ? sense.definition : '';
    for (const match of collectReferenceMatches(definition, currentId)) {
      if (seen.has(match.id)) continue;
      seen.add(match.id);
      results.push(match.id);
    }
  }
  return results;
}

/**
 * Split a plain-text dictionary definition into safe text and Strong's-link
 * segments so React can render references as real buttons without HTML.
 */
export function splitLexiconDefinition(definition, currentId) {
  const text = String(definition || '');
  const matches = collectReferenceMatches(text, currentId);
  if (!matches.length) return [{ type: 'text', text }];
  const segments = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.start > cursor) segments.push({ type: 'text', text: text.slice(cursor, match.start) });
    segments.push({ type: 'strongs', id: match.id, text: text.slice(match.start, match.end) });
    cursor = match.end;
  }
  if (cursor < text.length) segments.push({ type: 'text', text: text.slice(cursor) });
  return segments;
}

/**
 * Build an official STEP Bible search URL for all occurrences of a Strong's
 * number. The external search is explicit; no local verse occurrences are
 * inferred from dictionary prose.
 */
export function getStepBibleStrongSearchUrl(strongsId) {
  const match = String(strongsId || '').trim().toUpperCase().replace(/\s+/g, '').match(/^([GH])0*(\d{1,5})[A-Z]?$/);
  if (!match) return null;
  const id = normalizeReference(match[1], match[2]);
  if (!id) return null;
  return 'https://www.stepbible.org/?q=' + encodeURIComponent('strong=' + id) + '&skipwelcome';
}
