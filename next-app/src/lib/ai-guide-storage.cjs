'use strict';

const VALID_VIEWS = new Set([
  'overview', 'library', 'reader', 'study', 'word-studies', 'references',
  'tensions', 'archive', 'dossiers', 'dossier', 'account', 'feedback', 'ai'
]);
const MAX_MESSAGES = 100;
const MAX_MESSAGE_LENGTH = 20000;

function conversationKey(userId, book, chapter, translation) {
  const user = String(userId || '').trim();
  const passageBook = String(book || '').trim();
  const passageChapter = Number(chapter);
  const version = String(translation || '').trim();
  if (!user || !passageBook || !Number.isSafeInteger(passageChapter) || passageChapter < 1 || !version) return '';
  return 'ibs-ai-guide-conversation-v1:' + encodeURIComponent(user) + ':' +
    encodeURIComponent(passageBook.toLowerCase()) + ':' + passageChapter + ':' + encodeURIComponent(version.toUpperCase());
}

function normalizeMessages(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-MAX_MESSAGES).filter(message =>
    message && typeof message === 'object' &&
    (message.role === 'user' || message.role === 'assistant') &&
    typeof message.content === 'string' && message.content.trim().length > 0
  ).map(message => ({
    role: message.role,
    content: message.content.slice(0, MAX_MESSAGE_LENGTH)
  }));
}

function readConversation(storage, key) {
  if (!storage || !key) return [];
  try {
    const parsed = JSON.parse(storage.getItem(key) || '[]');
    return normalizeMessages(parsed);
  } catch (_) {
    return [];
  }
}

function writeConversation(storage, key, messages) {
  if (!storage || !key) return false;
  try {
    storage.setItem(key, JSON.stringify(normalizeMessages(messages)));
    return true;
  } catch (_) {
    return false;
  }
}

function readLastWorkspaceView(storage) {
  if (!storage) return 'overview';
  try {
    const value = storage.getItem('ibs-next-last-workspace-view-v1');
    return VALID_VIEWS.has(value) ? value : 'overview';
  } catch (_) {
    return 'overview';
  }
}

function writeLastWorkspaceView(storage, view) {
  if (!storage || !VALID_VIEWS.has(view)) return false;
  try {
    storage.setItem('ibs-next-last-workspace-view-v1', view);
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = {
  conversationKey,
  normalizeMessages,
  readConversation,
  writeConversation,
  readLastWorkspaceView,
  writeLastWorkspaceView
};
