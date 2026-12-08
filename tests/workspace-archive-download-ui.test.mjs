import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const archive = readFileSync(new URL('../next-app/src/lib/workspace-archive.mjs', import.meta.url), 'utf8');

test('Export workspace button is connected to the validated archive download handler', () => {
  assert.match(app, /onClick=\{downloadWorkspaceArchive\}[^>]*>Export workspace/);
  assert.match(app, /buildWorkspaceArchive\(readCurrentArchiveStores\(\)/);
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
