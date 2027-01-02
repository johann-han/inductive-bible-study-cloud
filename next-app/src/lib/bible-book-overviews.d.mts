export interface BibleBookOutlineSection {
  title: string;
  range: string;
  startChapter: number;
  endChapter: number;
  summary: string;
}

export interface BibleBookOverview {
  genre: string;
  overview: string;
  purpose: string;
  centralTheme: string;
  keyThemes: readonly string[];
  outline: readonly BibleBookOutlineSection[];
}

export declare const BIBLE_BOOK_OVERVIEWS: Readonly<Record<string, BibleBookOverview>>;
export declare function getBibleBookOverview(name: string): BibleBookOverview | undefined;
