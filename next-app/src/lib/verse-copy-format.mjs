export type CopiedVerse = { number: number; text: string };

function formatVerseReference(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let index = 0; index < sorted.length;) {
    const start = sorted[index];
    let end = start;
    while (index + 1 < sorted.length && sorted[index + 1] === end + 1) {
      index += 1;
      end = sorted[index];
    }
    ranges.push(start === end ? String(start) : start + '-' + end);
    index += 1;
  }
  return ranges.join(',');
}

export function formatCopiedVerses(book: string, chapter: number, translation: string, verses: CopiedVerse[]): string {
  const ordered = [...verses].sort((a, b) => a.number - b.number);
  if (!ordered.length) return '';
  const verseLines = ordered.map(verse => verse.number + ' ' + verse.text);
  const reference = book + ' ' + chapter + ':' + formatVerseReference(ordered.map(verse => verse.number)) + ' (' + translation + ')';
  const last = verseLines.length - 1;
  verseLines[last] += ' — ' + reference;
  return verseLines.join('\n');
}
