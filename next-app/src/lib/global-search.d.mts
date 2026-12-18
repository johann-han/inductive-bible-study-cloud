import type { BibleTranslation, StudyStage, PreviewDrafts } from './bible.mjs';

export interface BibleSearchVerse {
  id: string;
  book: string;
  bookId: string;
  testament: 'OT' | 'NT';
  bookOrder: number;
  chapter: number;
  verse: number;
  text: string;
}
export interface BibleSearchResult extends BibleSearchVerse {
  excerpt: string;
}
export interface BibleSearchOptions {
  book?: string;
  testament?: 'OT' | 'NT';
  limit?: number;
}
export interface BibleSearchResponse {
  results: BibleSearchResult[];
  total: number;
  truncated: boolean;
}
export interface StudyNoteSearchResult {
  id: string;
  book: string;
  chapter: number;
  stage: StudyStage;
  stageLabel: string;
  updatedAt: string | null;
  excerpt: string;
}
export declare function getBibleSearchSourceId(translation: string): string;
export declare function buildBibleSearchIndex(payload: unknown): BibleSearchVerse[];
export declare function searchBibleIndex(index: BibleSearchVerse[], query: string, options?: BibleSearchOptions): BibleSearchResponse;
export declare function searchStudyNotes(drafts: PreviewDrafts, query: string, options?: { limit?: number }): StudyNoteSearchResult[];
export declare function loadBibleSearchIndex(translation: BibleTranslation | string, options?: { fetcher?: typeof fetch; cache?: boolean }): Promise<BibleSearchVerse[]>;
export declare function clearBibleSearchIndexCache(): void;
