import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const archive = readFileSync(new URL('../next-app/src/lib/workspace-archive.mjs', import.meta.url), 'utf8');

test('Export workspace button is connected to the validated archive download handler', () => {
  assert.match(app, /onClick=\{downloadWorkspaceArchive\}[^>]*>Export workspace/);
  assert.match(app, /getCurrentArchiveUserId\(\)[\s\S]*?buildWorkspaceArchive\(readCurrentArchiveStores\(userId\)/);
  assert.match(app, /aiGuideConversations: listUserConversations\(getWorkspaceStorage\(\), userId\)/);
  assert.match(app, /new Blob\(\[payload\], \{ type: 'application\/json;charset=utf-8' \}\)/);
  assert.match(app, /URL\.createObjectURL\(blob\)/);
  assert.match(app, /anchor\.download = 'ibs-workspace-archive-/);
  assert.match(app, /document\.body\.appendChild\(anchor\)[\s\S]*?anchor\.click\(\)/);
  assert.match(app, /URL\.revokeObjectURL\(objectUrl\), 10000\)/);
});

test('Export reports a successful download start and shows validation errors instead of failing silently', () => {
  assert.match(app, /Archive download started/);
  assert.match(app, /Check your browser Downloads folder/);
  assert.match(app, /setWorkspaceExportNotice\('Export failed: ' \+ message\)/);
  assert.match(app, /setArchiveError\(message\)/);
});

test('workspace archive validator uses every Bible Reader markup type', () => {
  assert.match(archive, /import \{ SCRIPTURE_MARKUP_TYPES \} from '\.\/scripture-markup\.mjs'/);
  assert.match(archive, /new Set\(SCRIPTURE_MARKUP_TYPES\.map\(type => type\.id\)\)/);
  assert.doesNotMatch(archive, /const VALID_TAGS = new Set\(\['key-word', 'repeated-idea', 'contrast', 'command', 'promise', 'question'\]\)/);
});

test('archive restore rejects AI conversations for another account and requires review of history warnings', () => {
  assert.match(app, /incomingConversations\.some\(conversation => conversation\.userId !== userId\)/);
  assert.match(app, /archivePreview\.warnings\?\.length && !archiveWarningsAcknowledged/);
  assert.match(app, /setArchiveWarningsAcknowledged\(event\.target\.checked\)/);
  assert.match(app, /window\.dispatchEvent\(new Event\('ibs-ai-guide-conversations-updated'\)\)/);
});

test('archive Replace mode can remove obsolete signed-in-user AI conversation keys transactionally', () => {
  assert.match(app, /if \(store === 'aiGuideConversations'\)/);
  assert.match(app, /return \[key, retained \? JSON\.stringify\(retained\.messages\) : null\]/);
  assert.match(app, /persistWorkspaceArchiveWrites\(getWorkspaceStorage\(\), writes\)/);
});

test('archive preview shows passage-history warnings and blocks restore until acknowledgement', () => {
  assert.match(app, /Historical study-integrity warnings/);
  assert.match(app, /archivePreview\.warnings\.map/);
  assert.match(app, /archiveWarningsAcknowledged/);
  assert.match(app, /disabled=\{archiveWorking \|\| Boolean\(archivePreview\.warnings\?\.length && !archiveWarningsAcknowledged\) \|\| Boolean\(!archivePreview\.ownerUserId && !archiveOwnerAcknowledged\)\}/);
});

test('AI Guide refreshes the active transcript after a workspace archive restore', async () => {
  const { readFileSync } = await import('node:fs');
  const aiPage = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');
  assert.match(aiPage, /ibs-ai-guide-conversations-updated/);
  assert.match(aiPage, /setMessages\(readConversation\(getWorkspaceStorage\(\), storageKey\)\)/);
});

test('workspace export checks the browser owner and writes an account-bound version-4 archive', () => {
  assert.match(app, /assertWorkspaceOwner\(getWorkspaceStorage\(\), result.data.user.id\)/);
  assert.match(app, /ownerUserId: userId/);
  assert.match(app, /validated\.ownerUserId && validated\.ownerUserId !== userId/);
  assert.match(app, /const workspaceOwner = assertWorkspaceOwner\(getWorkspaceStorage\(\), userId\)/);
  assert.match(app, /if \(workspaceOwner\.isUnowned\) writes\.unshift\(\[WORKSPACE_OWNER_STORAGE_KEY, userId\]\)/);
});

test('legacy archives without owner metadata require explicit authorised-import acknowledgement', () => {
  assert.match(app, /!archivePreview\.ownerUserId && <>/);
  assert.match(app, /archiveOwnerAcknowledged/);
  assert.match(app, /authorised to import its study and research data/);
  assert.match(app, /!archivePreview\.ownerUserId && !archiveOwnerAcknowledged/);
});
