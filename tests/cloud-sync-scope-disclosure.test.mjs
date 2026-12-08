import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WORKSPACE_ARCHIVE_STORES } from '../next-app/src/lib/workspace-archive.mjs';

const panel = readFileSync(new URL('../next-app/src/CloudSyncPanel.tsx', import.meta.url), 'utf8');

test('Cloud Sync explicitly describes the study records and Recently Deleted it synchronises', () => {
  assert.match(panel, /What Cloud Sync saves/);
  assert.match(panel, /Bible study notes, active study stage and Recently Deleted studies are synchronised/);
});

test('Cloud Sync identifies browser-local research collections and advises a workspace export', () => {
  assert.match(panel, /Saved in this browser only/);
  for (const label of [
    'Scripture and word markup',
    'Word Studies',
    'Cross-references',
    'Evidence Manager records',
    'Claim Synthesis',
    'Doctrine Reviews',
    'The Theological Tension Register',
    'dossier versions',
    'AI Study Guide conversations'
  ]) {
    assert.ok(panel.includes(label), 'scope notice should identify ' + label);
  }
  assert.match(panel, /Export workspace/);
  assert.match(panel, /clearing browser data or moving to another device/);
});

test('the workspace archive includes supported local research stores that are not in Cloud Sync', () => {
  for (const store of [
    'scriptureMarkup', 'wordMarkup', 'markupColors', 'crossReferences',
    'evidence', 'claimSynthesis', 'doctrineReviews', 'theologicalTensions',
    'dossierVersions', 'wordStudies', 'deletedStudies'
  ]) {
    assert.ok(Object.hasOwn(WORKSPACE_ARCHIVE_STORES, store), 'workspace archive should include ' + store);
  }
});

test('AI Guide transcript storage is not misrepresented as part of the workspace archive', () => {
  const archivedKeys = Object.values(WORKSPACE_ARCHIVE_STORES);
  assert.equal(archivedKeys.includes('ibs-ai-guide-conversation-v1'), false);
  assert.match(panel, /AI Study Guide conversations/);
});
