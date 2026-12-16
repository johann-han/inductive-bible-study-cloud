export const DAILY_VERSE_STORAGE_KEY = 'ibs-verse-of-the-day-shown-v1';

export const DAILY_VERSE_REFERENCES = Object.freeze([
  { book: 'Psalms', chapter: 23, verse: 1 },
  { book: 'Psalms', chapter: 27, verse: 1 },
  { book: 'Psalms', chapter: 46, verse: 1 },
  { book: 'Psalms', chapter: 119, verse: 105 },
  { book: 'Proverbs', chapter: 3, verse: 5 },
  { book: 'Proverbs', chapter: 16, verse: 3 },
  { book: 'Isaiah', chapter: 40, verse: 31 },
  { book: 'Isaiah', chapter: 41, verse: 10 },
  { book: 'Jeremiah', chapter: 17, verse: 7 },
  { book: 'Micah', chapter: 6, verse: 8 },
  { book: 'Matthew', chapter: 5, verse: 16 },
  { book: 'Matthew', chapter: 6, verse: 33 },
  { book: 'Matthew', chapter: 11, verse: 28 },
  { book: 'Matthew', chapter: 28, verse: 19 },
  { book: 'John', chapter: 1, verse: 1 },
  { book: 'John', chapter: 3, verse: 16 },
  { book: 'John', chapter: 8, verse: 12 },
  { book: 'John', chapter: 14, verse: 6 },
  { book: 'John', chapter: 15, verse: 5 },
  { book: 'Acts', chapter: 1, verse: 8 },
  { book: 'Romans', chapter: 5, verse: 8 },
  { book: 'Romans', chapter: 8, verse: 28 },
  { book: 'Romans', chapter: 10, verse: 17 },
  { book: '1 Corinthians', chapter: 13, verse: 4 },
  { book: '2 Corinthians', chapter: 5, verse: 17 },
  { book: 'Galatians', chapter: 5, verse: 22 },
  { book: 'Ephesians', chapter: 2, verse: 8 },
  { book: 'Philippians', chapter: 4, verse: 6 },
  { book: 'Philippians', chapter: 4, verse: 13 },
  { book: 'Hebrews', chapter: 11, verse: 1 },
  { book: '1 Peter', chapter: 5, verse: 7 }
]);

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

export function getDailyVerseReference(date = new Date()) {
  const year = date.getFullYear();
  const dayNumber = Math.floor((Date.UTC(year, date.getMonth(), date.getDate()) - Date.UTC(year, 0, 0)) / 86400000);
  return DAILY_VERSE_REFERENCES[(dayNumber - 1) % DAILY_VERSE_REFERENCES.length];
}
