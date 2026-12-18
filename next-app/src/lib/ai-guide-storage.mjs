const VALID_VIEWS = new Set([
  'overview', 'library', 'reader', 'study', 'word-studies', 'references',
  'tensions', 'archive', 'dossiers', 'dossier', 'account', 'feedback', 'ai'
]);
const VALID_STAGES = new Set(['observe', 'interpret', 'doctrine', 'apply']);
const MAX_MESSAGES = 100;
const MAX_MESSAGE_LENGTH = 20000;

export function conversationKey(userId, book, chapter, translation) {
  const user = String(userId || '').trim();
  const passageBook = String(book || '').trim();
  const passageChapter = Number(chapter);
  const version = String(translation || '').trim();
  if (!user || !passageBook || !Number.isSafeInteger(passageChapter) || passageChapter < 1 || !version) return '';
  return 'ibs-ai-guide-conversation-v1:' + encodeURIComponent(user) + ':' +
    encodeURIComponent(passageBook.toLowerCase()) + ':' + passageChapter + ':' + encodeURIComponent(version.toUpperCase());
}

export function normalizeMessages(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(-MAX_MESSAGES).filter(message =>
    message && typeof message === 'object' &&
    (message.role === 'user' || message.role === 'assistant') &&
    typeof message.content === 'string' && message.content.trim().length > 0
  ).map(message => {
    const normalized = {
      role: message.role,
      content: message.content.slice(0, MAX_MESSAGE_LENGTH)
    };
    if (VALID_STAGES.has(message.stage)) normalized.stage = message.stage;
    return normalized;
  });
}

export function conversationMessagesForStage(value, stage) {
  if (!VALID_STAGES.has(stage)) return [];
  return normalizeMessages(value).filter(message => message.stage === stage);
}

export function readConversation(storage, key) {
  if (!storage || !key) return [];
  try {
    const parsed = JSON.parse(storage.getItem(key) || '[]');
    return normalizeMessages(parsed);
  } catch (_) {
    return [];
  }
}

export function writeConversation(storage, key, messages) {
  if (!storage || !key) return false;
  try {
    storage.setItem(key, JSON.stringify(normalizeMessages(messages)));
    return true;
  } catch (_) {
    return false;
  }
}

export function readLastWorkspaceView(storage) {
  if (!storage) return 'overview';
  try {
    const value = storage.getItem('ibs-next-last-workspace-view-v1');
    return VALID_VIEWS.has(value) ? value : 'overview';
  } catch (_) {
    return 'overview';
  }
}

export function writeLastWorkspaceView(storage, view) {
  if (!storage || !VALID_VIEWS.has(view)) return false;
  try {
    storage.setItem('ibs-next-last-workspace-view-v1', view);
    return true;
  } catch (_) {
    return false;
  }
}


function canonicalBibleBookName(value) {
  const normalized = String(value || '').toLowerCase();
  if (normalized === 'song of solomon') return 'Song of Solomon';
  return normalized.split(' ').map(part =>
    part ? part.charAt(0).toUpperCase() + part.slice(1) : ''
  ).join(' ');
}

export function listUserConversations(storage, userId) {
  if (!storage || !userId || !Number.isInteger(storage.length)) return [];
  const prefix = 'ibs-ai-guide-conversation-v1:' + encodeURIComponent(String(userId).trim()) + ':';
  const conversations = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
    const parts = key.slice(prefix.length).split(':');
    if (parts.length !== 3) throw new Error('An AI Study Guide storage key for this account is malformed. Export was stopped so no conversation is silently omitted.');
    let book;
    let translation;
    try {
      book = canonicalBibleBookName(decodeURIComponent(parts[0]));
      translation = decodeURIComponent(parts[2]).toUpperCase();
    } catch (_) {
      throw new Error('An AI Study Guide storage key for this account contains invalid passage encoding. Export was stopped so no conversation is silently omitted.');
    }
    const chapter = Number(parts[1]);
    if (!book || !Number.isSafeInteger(chapter) || chapter < 1 || !translation) {
      throw new Error('An AI Study Guide storage key for this account contains an invalid passage reference. Export was stopped so no conversation is silently omitted.');
    }
    let parsed;
    try {
      parsed = JSON.parse(storage.getItem(key) || '[]');
    } catch (_) {
      throw new Error('An AI Study Guide conversation for ' + book + ' ' + chapter + ' contains invalid JSON. Export was stopped so no conversation is silently omitted.');
    }
    const messages = normalizeMessages(parsed);
    if (!Array.isArray(parsed) || messages.length !== parsed.length) {
      throw new Error('An AI Study Guide conversation for ' + book + ' ' + chapter + ' contains invalid messages. Export was stopped so no conversation is silently omitted.');
    }
    if (parsed.some(message => typeof message.content === 'string' && message.content.length > MAX_MESSAGE_LENGTH)) {
      throw new Error('An AI Study Guide conversation for ' + book + ' ' + chapter + ' contains a message larger than the archive limit. Export was stopped so no text is silently truncated.');
    }
    if (!messages.length) continue;
    conversations.push({
      id: key,
      userId: String(userId).trim(),
      book,
      chapter,
      translation,
      messages
    });
  }
  return conversations.sort((left, right) =>
    left.book.localeCompare(right.book) || left.chapter - right.chapter || left.translation.localeCompare(right.translation)
  );
}
