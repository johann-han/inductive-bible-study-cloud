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
  assert.doesNotMatch(account.slice(account.indexOf('const runMigrationAudit'), account.indexOf('const refreshFeedback')), /method:\s*['"]POST|method:\s*['"]PUT|upsertStudies|upsertSermons/i);
});

test('migration audit displays aggregate and per-account metadata but no study or sermon payload fields', () => {
  const start = account.indexOf('admin-migration-audit-card');
  const end = account.indexOf('admin-requests-card', start);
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
  const end = account.indexOf('const refreshFeedback', start);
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

