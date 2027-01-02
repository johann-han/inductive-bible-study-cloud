export const DAILY_VERSE_STORAGE_KEY: string;
export const DAILY_VERSE_REFERENCES: readonly Readonly<{ book: string; chapter: number; verse: number }>[];
export function getLocalDateKey(date?: Date): string;
export function getDailyVerseReference(date?: Date): Readonly<{ book: string; chapter: number; verse: number }>;
