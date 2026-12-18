export type VisualMarkupTool = 'pen' | 'arrow' | 'circle' | 'underline';
export interface VisualMarkupPoint { x: number; y: number; }
export interface VisualMarkupStroke { id: string; tool: VisualMarkupTool; color: string; width: number; points: VisualMarkupPoint[]; verseNumbers: number[]; }
export interface VisualMarkupVerse { number: number; text: string; }
export interface VisualMarkupVerseLayout {
  number: number;
  numberX: number; numberY: number; numberWidth: number; numberHeight: number;
  textX: number; textY: number; textWidth: number; textHeight: number;
  textFontSize: number; textLineHeight: number;
}
export interface VisualMarkupRecord {
  id: string; title: string; book: string; chapter: number;
  translation: 'KJV' | 'BSB' | 'ASV' | 'WEB' | 'BBE';
  savedAt: string; width: number; height: number; fontSize: number;
  verses: VisualMarkupVerse[]; verseLayouts?: VisualMarkupVerseLayout[];
  strokes: VisualMarkupStroke[];
}
export declare function isVisualMarkupRecord(value: unknown): value is VisualMarkupRecord;
export declare function normalizeVisualMarkupRecords(value: unknown): VisualMarkupRecord[];
export declare function scaleVisualMarkupStrokeForPreview(stroke: VisualMarkupStroke, width: number, height: number): VisualMarkupStroke;
export declare function scaleVisualMarkupStrokesForPreview(strokes: VisualMarkupStroke[], width: number, height: number): VisualMarkupStroke[];
export declare function createVisualMarkupRecord(input: Omit<VisualMarkupRecord, 'id' | 'savedAt'> & Partial<Pick<VisualMarkupRecord, 'id' | 'savedAt'>>): VisualMarkupRecord;
