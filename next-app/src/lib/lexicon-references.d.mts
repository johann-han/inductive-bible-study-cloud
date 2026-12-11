export interface LexiconStrongReferenceSegment {
  type: 'text' | 'strongs';
  text: string;
  id?: string;
}
export declare function extractLexiconStrongReferences(senses: Array<{ definition?: string }>, currentId?: string): string[];
export declare function splitLexiconDefinition(definition: string, currentId?: string): LexiconStrongReferenceSegment[];
export declare function getStepBibleStrongSearchUrl(strongsId: string): string | null;
