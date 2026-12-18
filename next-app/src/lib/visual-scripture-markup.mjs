const TOOLS = new Set(['pen', 'arrow', 'circle', 'underline']);
const TRANSLATIONS = new Set(['KJV', 'BSB', 'ASV', 'WEB', 'BBE']);
const MAX_MARKUPS = 40;
const MAX_STROKES = 120;
const MAX_POINTS = 3000;

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function isPoint(value) { return isObject(value) && Number.isFinite(value.x) && Number.isFinite(value.y) && value.x >= 0 && value.x <= 10000 && value.y >= 0 && value.y <= 10000; }

export function isVisualMarkupRecord(value) {
  if (!isObject(value) || typeof value.id !== 'string' || !value.id.trim() || typeof value.title !== 'string' || !value.title.trim() ||
      typeof value.book !== 'string' || !value.book.trim() || !Number.isInteger(value.chapter) || value.chapter < 1 ||
      !TRANSLATIONS.has(value.translation) || typeof value.savedAt !== 'string' || !Number.isFinite(Date.parse(value.savedAt)) ||
      !Number.isFinite(value.width) || value.width < 100 || value.width > 10000 || !Number.isFinite(value.height) || value.height < 100 || value.height > 50000 ||
      !Number.isFinite(value.fontSize) || value.fontSize < 12 || value.fontSize > 48 || !Array.isArray(value.verses) || value.verses.length < 1 || value.verses.length > 300 ||
      !Array.isArray(value.strokes) || value.strokes.length < 1 || value.strokes.length > MAX_STROKES) return false;
  if (!value.verses.every(verse => isObject(verse) && Number.isInteger(verse.number) && verse.number > 0 && verse.number <= 300 && typeof verse.text === 'string' && verse.text.length <= 5000)) return false;
  let pointCount = 0;
  return value.strokes.every(stroke => {
    if (!isObject(stroke) || typeof stroke.id !== 'string' || !stroke.id.trim() || !TOOLS.has(stroke.tool) || typeof stroke.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(stroke.color) ||
        !Number.isFinite(stroke.width) || stroke.width < 1 || stroke.width > 1000 || !Array.isArray(stroke.points) || stroke.points.length < 1 || stroke.points.length > MAX_POINTS ||
        !Array.isArray(stroke.verseNumbers) || !stroke.verseNumbers.every(number => Number.isInteger(number) && number > 0 && number <= 300) || !stroke.points.every(isPoint)) return false;
    pointCount += stroke.points.length;
    return pointCount <= MAX_POINTS;
  });
}

export function normalizeVisualMarkupRecords(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-MAX_MARKUPS).filter(isVisualMarkupRecord).map(record => ({
    id: record.id, title: record.title, book: record.book, chapter: record.chapter, translation: record.translation, savedAt: new Date(record.savedAt).toISOString(),
    width: record.width, height: record.height, fontSize: record.fontSize, verses: record.verses.map(verse => ({ number: verse.number, text: verse.text })),
    strokes: record.strokes.map(stroke => ({ id: stroke.id, tool: stroke.tool, color: stroke.color, width: stroke.width, points: stroke.points.map(point => ({ x: point.x, y: point.y })), verseNumbers: [...new Set(stroke.verseNumbers)].sort((a, b) => a - b) }))
  }));
}

/**
 * Convert normalized drawing-grid coordinates to the saved passage's pixel
 * coordinate system so the SVG preview aligns with the captured Scripture.
 */
export function scaleVisualMarkupStrokeForPreview(stroke, width, height) {
  if (!isObject(stroke) || !Number.isFinite(width) || width < 100 ||
      !Number.isFinite(height) || height < 100 ||
      !Array.isArray(stroke.points) || !stroke.points.every(isPoint) ||
      !Number.isFinite(stroke.width) || stroke.width <= 0) {
    throw new TypeError('A valid visual markup stroke and preview dimensions are required.');
  }
  const xScale = width / 10000;
  const yScale = height / 10000;
  return {
    ...stroke,
    width: stroke.width * xScale,
    points: stroke.points.map(point => ({
      x: point.x * xScale,
      y: point.y * yScale
    }))
  };
}

export function scaleVisualMarkupStrokesForPreview(strokes, width, height) {
  if (!Array.isArray(strokes)) return [];
  return strokes.map(stroke => scaleVisualMarkupStrokeForPreview(stroke, width, height));
}

export function createVisualMarkupRecord(input) {
  const record = { ...input, id: typeof input?.id === 'string' && input.id.trim() ? input.id : 'visual-' + Date.now().toString(36), savedAt: typeof input?.savedAt === 'string' ? input.savedAt : new Date().toISOString() };
  if (!isVisualMarkupRecord(record)) throw new TypeError('The visual Scripture markup is incomplete or exceeds the supported size.');
  return normalizeVisualMarkupRecords([record])[0];
}