export type AiGuideStage = 'observe' | 'interpret' | 'doctrine' | 'apply';
export type AiGuideMessage = { role: 'user' | 'assistant'; content: string; stage?: AiGuideStage };
export function conversationMessagesForStage(value: unknown, stage: AiGuideStage): AiGuideMessage[];
export function conversationKey(userId: string, book: string, chapter: number, translation: string): string;
export function normalizeMessages(value: unknown): AiGuideMessage[];
export function readConversation(storage: Storage | null, key: string): AiGuideMessage[];
export function writeConversation(storage: Storage | null, key: string, messages: AiGuideMessage[]): boolean;
export function readLastWorkspaceView(storage: Storage | null): string;
export function writeLastWorkspaceView(storage: Storage | null, view: string): boolean;
export type AiGuideConversationArchiveRecord = {
  id: string;
  userId: string;
  book: string;
  chapter: number;
  translation: string;
  messages: AiGuideMessage[];
};
export function listUserConversations(storage: Storage | null, userId: string): AiGuideConversationArchiveRecord[];
