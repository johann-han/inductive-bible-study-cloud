export interface StrongOccurrence {
  bookId: string;
  chapter: number;
  verse: number;
  language: 'hebrew' | 'aramaic' | 'greek' | 'language not supplied';
  originalText: string;
  transliteration: string;
  parsing: string;
  position: number | null;
}

export interface StrongOccurrenceCoverage {
  bookCount: number;
  chapterCount: number;
  expectedChapterCount: number;
  wordTokenCount: number;
  expectedWordTokenCount: number | null;
  strongTaggedTokenCount: number;
  wordCountMatchesDatasetMetadata: boolean | null;
}

export interface StrongOccurrenceSearchResult {
  id: string;
  occurrences: StrongOccurrence[];
  coverage: StrongOccurrenceCoverage | null;
  source: { name: string; url: string; license: string } | null;
}

export declare function fetchStrongsOccurrences(
  strongsId: string,
  options?: { signal?: AbortSignal; fetcher?: typeof fetch; baseUrl?: string }
): Promise<StrongOccurrenceSearchResult>;
export declare function clearStrongsOccurrenceCache(): void;
