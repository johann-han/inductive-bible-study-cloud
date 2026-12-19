import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const panel = readFileSync(new URL('../next-app/src/CloudSyncPanel.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/cloud-sync.css', import.meta.url), 'utf8');

test('cloud conflict panel offers explicit browser and cloud copy choices', () => {
  assert.match(panel, /Choose which note copy to keep/);
  assert.match(panel, /Browser copy/);
  assert.match(panel, /Cloud copy/);
  assert.match(panel, /chooseConflictResolution\(item\.resolutionKey!, 'local'\)/);
  assert.match(panel, /chooseConflictResolution\(item\.resolutionKey!, 'cloud'\)/);
});

test('cloud sync confirmation remains blocked until every resolvable conflict is selected', () => {
  assert.match(panel, /disabled=\{working \|\| plan\.conflicts\.length > 0\}/);
  assert.match(panel, /The selected copy supplies differing stage notes and the active stage/);
  assert.match(panel, /Compatible unique version-history entries/);
  assert.match(panel, /Nothing is written until you confirm the merge/);
});

test('cloud sync refreshes the preview and clears choices when either side changed after review', () => {
  assert.match(panel, /localSignature !== preview\.localSignature\s*\|\|\s*cloudSignature !== preview\.cloudSignature/);
  assert.match(panel, /setResolutions\(\{\}\);[\s\S]*?setPreview\(\{ plan: refreshedPlan/);
  assert.match(panel, /Review the refreshed merge preview/);
});

test('unrecognised or malformed cloud rows are not offered an unsafe manual override', () => {
  assert.match(panel, /item\.canResolve && item\.resolutionKey/);
  assert.match(panel, /This record cannot be safely resolved here/);
});

test('version-history conflicts can be expanded to compare local and cloud snapshots', () => {
  assert.match(panel, /Compare saved history snapshot/);
  assert.match(panel, /Browser copy/);
  assert.match(panel, /Cloud copy/);
  assert.match(panel, /history\.local\.sections\[stage\]/);
  assert.match(panel, /history\.cloud\.sections\[stage\]/);
  assert.doesNotMatch(panel, /sections\[stage\]\.slice/);
  assert.match(panel, /Full saved stage text is shown for comparison/);
});

test('selected copies remain visible for review before final confirmation', () => {
  assert.match(panel, /Selected copies · awaiting confirmation/);
  assert.match(panel, /key\.replaceAll\('\|', ' '\)/);
  assert.match(panel, /choice === 'local' \? 'Browser copy' : 'Cloud copy'/);
});

test('cloud conflict review uses one outer scroll area and provides a wider desktop reading panel', () => {
  assert.match(css, /width:min\(660px,calc\(100vw - 28px\)\)/);
  assert.match(css, /max-height:min\(86vh,860px\)/);
  assert.match(css, /\.cloud-sync-conflicts ul\{padding-left:22px;max-height:none;overflow:visible/);
  assert.doesNotMatch(css, /\.cloud-sync-conflicts ul\{[^}]*max-height:150px/);
});


test('read-only merge preview lists the source and reason for every planned study row', () => {
  assert.match(panel, /Planned handling for each study/);
  assert.match(panel, /plan\.decisions\.map\(item/);
  assert.match(panel, /item\.label/);
  assert.match(panel, /item\.reason/);
  assert.match(panel, /Different stage notes/);
  assert.match(panel, /different study-note text is never selected automatically/i);
  assert.match(panel, /stageContentDifferences/);
  assert.match(panel, /Compare .* notes/);
  assert.match(panel, /unique visual markups/);
});


test('conflicting note text is shown side by side before the browser/cloud choice', () => {
  assert.match(panel, /stageContentDifferences\?\.map\(difference/);
  assert.match(panel, /Browser copy/);
  assert.match(panel, /Cloud copy/);
  assert.match(panel, /difference\.local \|\| '\(empty\)'/);
  assert.match(panel, /difference\.cloud \|\| '\(empty\)'/);
  assert.match(panel, /Choose which note copy to keep/);
});

test('duplicate visual-markup IDs are visible and resolved without discarding unique drawings', () => {
  assert.match(panel, /visualMarkupConflicts\?\.map\(markup/);
  assert.match(panel, /Other unique visual markups from both copies will be combined/);
  assert.match(panel, /conflictingVisualMarkupIds/);
});


test('first-sync merge mode displays complete note comparisons and metadata-preservation warnings', () => {
  assert.match(panel, /preserveDistinctMetadata/);
  assert.match(panel, /Protected merge review/);
  assert.match(panel, /unique version-history entries, selected verses, visual markups/i);
  assert.match(css, /\.cloud-sync-stage-diff/);
});


test('open workspaces poll cloud changes and refresh when the tab becomes active', () => {
  assert.match(panel, /window\.setInterval\(refreshFromCloud, 10000\)/);
  assert.match(panel, /window\.addEventListener\('focus', checkWhenVisible\)/);
  assert.match(panel, /document\.addEventListener\('visibilitychange', checkWhenVisible\)/);
  assert.match(panel, /Updated from another session/);
});

test('live refresh skips pending local edits and pauses for a review if edits race with a remote update', () => {
  assert.match(panel, /startingLocalSignature !== syncedSignatureRef\.current/);
  assert.match(panel, /currentLocalSignature !== startingLocalSignature/);
  assert.match(panel, /Cloud update paused/);
  assert.match(panel, /Automatic sync paused · another browser changed cloud data while this browser had unsaved edits/);
  assert.match(panel, /preserveDistinctMetadata: true/);
});

test('live refresh applies changed remote records locally without writing them back to cloud', () => {
  assert.match(panel, /changedCloudStudyKeys\(previousCloudRows, result\.rows\)/);
  assert.match(panel, /currentWorkspace\.onApply\(plan\.drafts/);
  assert.match(panel, /lastCloudRowsRef\.current = result\.rows/);
  assert.match(panel, /Updated from another session/);
});


test('concurrent-change previews explain that automatic sync is paused for review', () => {
  assert.match(panel, /Automatic sync is paused for review/);
  assert.match(panel, /Protected merge review/);
});
