const STRONG_REFERENCE_PATTERN = /(^|[^A-Za-z0-9])([GH])\s*(\d{1,5})([A-Z]?)(?=$|[^A-Za-z0-9])/gi;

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
