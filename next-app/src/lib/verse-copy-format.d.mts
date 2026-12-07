export type CopiedVerse = { number: number; text: string };
export function formatCopiedVerses(book: string, chapter: number, translation: string, verses: CopiedVerse[]): string;

export function formatVerseReference(numbers: number[]): string;
