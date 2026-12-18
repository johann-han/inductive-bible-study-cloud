import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');

test('workspace reads the current last-read passage each time the workspace mounts', () => {
  assert.doesNotMatch(app, /^const initialPassage = readSavedPassage\(\)/m);
  assert.match(
    app,
    /function WorkspaceApp\(\) \{\s*\/\/ Read the latest persisted reading when this workspace mounts\.[\s\S]*?const \[initialPassage\] = useState\(\(\) => readSavedPassage\(\)/
  );
});

test('routine Supabase access revalidation does not unmount an already-approved workspace', () => {
  assert.match(app, /const hasVerifiedAccessRef = useRef\(false\)/);
  assert.match(app, /if \(verifiedUserIdRef\.current !== normalizedUserId\) \{[\s\S]*?setStatus\('verifying'\)/);
  assert.match(app, /verifiedUserIdRef\.current = normalizedUserId;[\s\S]*?hasVerifiedAccessRef\.current = true;[\s\S]*?setStatus\('approved'\)/);
  assert.match(app, /if \(session\?\.access_token\) \{\s*if \(recoveryLinkSessionPendingRef\.current\) return;\s*void verifyAccess\(session\.access_token, session\.user\.id\);/);
  assert.match(app, /recoveryLinkSessionPendingRef\.current = false;[\s\S]*?hasVerifiedAccessRef\.current = false;[\s\S]*?setActiveWorkspaceUserId\(null\);/);
  assert.match(app, /onInvitationActivated=\{\(accessToken, userId\) => \{[\s\S]*?void verifyAccess\(accessToken, userId\)/);
});

test('reader stores book, chapter and translation immediately when the user changes them', () => {
  const readerStart = app.indexOf('<select id="translation-select"');
  const readerEnd = app.indexOf('<button className="primary-button open-study-workspace"', readerStart);
  assert.ok(readerStart >= 0 && readerEnd > readerStart, 'reader passage controls must be present');
  const controls = app.slice(readerStart, readerEnd);
  assert.match(controls, /writeSavedPassage\(\{ book, chapter, translation: nextTranslation \}\)/);
  assert.match(controls, /writeSavedPassage\(\{ book: nextBook, chapter: 1, translation \}\)/);
  assert.match(controls, /writeSavedPassage\(\{ book, chapter: nextChapter, translation \}\)/);
});

test('reader also persists its current passage after state changes and chapter navigation', () => {
  assert.match(app, /writeSavedPassage\(\{ book, chapter, translation \}\);[\s\S]*?fetchBibleChapter\(book, chapter, translation/);
  assert.match(app, /writeSavedPassage\(\{ book: nextBook, chapter: nextChapter, translation \}\);/);
});
