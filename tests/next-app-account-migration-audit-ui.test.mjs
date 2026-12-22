import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const account = readFileSync(new URL('../next-app/src/AccountPage.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('storage migration audit controls appear only for an administrator in the Azure SQL preview', () => {
  assert.match(account, /isAdmin && config\?\.previewTesterProgramme && config\?\.storageProvider === 'azure_sql'/);
  assert.match(account, /Only the configured administrator using password sign-in can run the migration audit|migration-audit/);
});

test('migration audit uses the current signed-in bearer token and a GET-only request', () => {
  assert.match(account, /apiRequest<\{[\s\S]*?\}>\('\/api\/storage\/migration-audit', session\.access_token\)/);
  assert.match(account, /recordsChanged !== false/);
  assert.match(account, /recordContentsReturned !== false/);
  assert.match(account, /result\.audit\?\.readOnly !== true/);
  const start = account.indexOf('const runMigrationAudit');
  const end = account.indexOf('const runMigrationManifest', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(account.slice(start, end), /method:\s*['"]POST|method:\s*['"]PUT|upsertStudies|upsertSermons/i);
});
test('migration audit displays aggregate and per-account metadata but no study or sermon payload fields', () => {
  const start = account.indexOf('admin-migration-audit-card');
  const end = account.indexOf('Unused info@ account records', start);
  assert.ok(start >= 0 && end > start);
  const panel = account.slice(start, end);
  assert.match(panel, /Account UUID/);
  assert.match(panel, /migrationAudit\.totals\.studies/);
  assert.match(panel, /migrationAudit\.totals\.sermons/);
  assert.match(panel, /softDeletedRows/);
  assert.doesNotMatch(panel, /sections|sermon_data|observe|interpret|doctrine|apply/i);
});

test('migration audit panel is responsive on desktop and mobile', () => {
  assert.match(styles, /\.admin-migration-audit-card\{grid-column:1\/-1\}/);
  assert.match(styles, /\.migration-audit-totals\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(styles, /@media\(max-width:640px\)\{\.migration-audit-totals\{grid-template-columns:1fr\}/);
  assert.match(styles, /\.migration-audit-account\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
});


test('migration manifest uses the current signed-in bearer token and a GET-only request', () => {
  assert.match(account, /apiRequest<\{[\s\S]*?\}>\('\/api\/storage\/migration-manifest', session\.access_token\)/);
  assert.match(account, /result\.manifest\?\.readOnly !== true/);
  assert.match(account, /result\.manifest\?\.recordsChanged !== false/);
  assert.match(account, /result\.manifest\?\.recordContentsReturned !== false/);
  const start = account.indexOf('const runMigrationManifest');
  const end = account.indexOf('const deleteUnusedInfoAccountSourceRecords', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(account.slice(start, end), /method:\s*['"]POST|method:\s*['"]PUT|upsertStudies|upsertSermons/i);
});
test('migration manifest UI displays stable record keys and timestamps but no payload fields', () => {
  const start = account.indexOf('Record-level manifest');
  const end = account.indexOf('admin-requests-card', start);
  assert.ok(start >= 0 && end > start);
  const panel = account.slice(start, end);
  assert.match(panel, /migrationManifest\.records\.studies/);
  assert.match(panel, /migrationManifest\.records\.sermons/);
  assert.match(panel, /record\.userId/);
  assert.match(panel, /record\.book/);
  assert.match(panel, /record\.sermonId/);
  assert.match(panel, /record\.updatedAt/);
  assert.match(panel, /record\.deletedAt/);
  assert.doesNotMatch(panel, /sections|sermon_data|observe|interpret|doctrine|apply/i);
});

test('migration manifest tables are horizontally scrollable on narrow screens', () => {
  assert.match(styles, /\.migration-manifest-table-wrap\{[^}]*overflow-x:auto/);
  assert.match(styles, /@media\(max-width:640px\)\{\.migration-manifest-heading/);
  assert.match(styles, /\.migration-manifest-table\{[^}]*min-width:680px/);
});



test('info account source cleanup is admin-only in the isolated Azure SQL Account panel', () => {
  assert.match(account, /isAdmin && config\?\.previewTesterProgramme && config\?\.storageProvider === 'azure_sql'/);
  assert.match(account, /Permanently removes only the two reviewed IBS studies/);
  assert.match(account, /Permanently delete the four info@ records from Azure SQL/);
});

test('info account source cleanup uses a POST with the current admin bearer token and validates exact deletion counts', () => {
  assert.match(account, /apiRequest<\{[\s\S]*?\}>\('\/api\/storage\/delete-unused-info-account-records', session\.access_token, \{ method: 'POST' \}\)/);
  assert.match(account, /9288ffb5-f08f-441f-92b4-2730e2d5d8f9/);
  assert.match(account, /studiesDeleted !== 2/);
  assert.match(account, /sermonsDeleted !== 2/);
  assert.match(account, /totalDeleted !== 4/);
  assert.match(account, /remainingStudies !== 0/);
  assert.match(account, /remainingSermons !== 0/);
  const start = account.indexOf('const deleteUnusedInfoAccountSourceRecords');
  const end = account.indexOf('const refreshFeedback', start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(account.slice(start, end), /userId:\s*|body:\s*JSON\.stringify/i);
});
test('source cleanup result is cleared when the administrator signs out or another account signs in', () => {
  const listenerStart = account.indexOf('supabase.auth.onAuthStateChange');
  const listenerEnd = account.indexOf('unsubscribe =', listenerStart);
  const listener = account.slice(listenerStart, listenerEnd);
  assert.match(listener, /event === 'SIGNED_IN'[\s\S]*?setInfoAccountCleanup\(null\)/);
  assert.match(listener, /if \(!nextSession\)[\s\S]*?setInfoAccountCleanup\(null\)/);
});

test('source cleanup UI is mobile-responsive and its irreversible action is visually distinguished', () => {
  assert.match(styles, /\.migration-source-cleanup\{[^}]*border:1px solid #efd0cc/);
  assert.match(styles, /\.migration-source-delete-button\{[^}]*background:#a83d32/);
  assert.match(styles, /@media\(max-width:640px\)\{\.migration-source-delete-button/);
});


test('five-study migration uses the current admin bearer token and a POST-only API call', () => {
  assert.match(account, /apiRequest<\{[\s\S]*?\}>\('\/api\/storage\/migrate-remaining-ibs-studies', session\.access_token, \{ method: 'POST' \}\)/);
  assert.match(account, /response\.recordsChanged !== true/);
  assert.match(account, /response\.recordContentsReturned !== false/);
  assert.match(account, /response\.sourceRecordsChanged !== false/);
  assert.match(account, /response\.migration\?\.totals\?\.studies !== 5/);
  assert.match(account, /response\.migration\?\.contentAndTimestampMatchCount !== 5/);
});

test('five-study migration UI describes preserved owners, complete sections and source retention', () => {
  const start = account.indexOf('Move the five remaining IBS studies to isolated Supabase');
  const end = account.indexOf('Record-level manifest', start);
  assert.ok(start >= 0 && end > start);
  const panel = account.slice(start, end);
  assert.ok(panel.includes('preserving the original owner UUIDs'));
  assert.ok(panel.includes('complete sections JSON'));
  assert.ok(panel.includes('Azure SQL remains unchanged'));
  assert.ok(panel.includes('Kerygma is not included'));
  assert.ok(panel.includes('Migrate five IBS studies to isolated Supabase'));
  assert.ok(panel.includes('contentAndTimestampMatchCount') || account.includes('contentAndTimestampMatchCount !== 5'));
});

test('migration verification state is cleared when a different account signs in or the user signs out', () => {
  const listenerStart = account.indexOf('supabase.auth.onAuthStateChange');
  const listenerEnd = account.indexOf('unsubscribe =', listenerStart);
  const listener = account.slice(listenerStart, listenerEnd);
  assert.match(listener, /event === 'SIGNED_IN'[\s\S]*?setStudyMigration\(null\)/);
  assert.match(listener, /if \(!nextSession\)[\s\S]*?setStudyMigration\(null\)/);
});

