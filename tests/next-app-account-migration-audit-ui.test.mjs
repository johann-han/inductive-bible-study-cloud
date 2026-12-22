import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const account = readFileSync(new URL('../next-app/src/AccountPage.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('storage migration audit controls appear only for an administrator in the Azure SQL preview', () => {
  assert.match(account, /isAdmin && config\?\.previewTesterProgramme && config\?\.storageProvider === 'azure_sql'/);
  assert.match(account, /isAdmin \|\| config\?\.storageProvider/);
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
  const start = account.indexOf('className="admin-migration-audit-card"');
  const end = account.indexOf('className="admin-requests-card"', start);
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

