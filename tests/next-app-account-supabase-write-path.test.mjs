import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const account = readFileSync(new URL('../next-app/src/AccountPage.tsx', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('Supabase write-path control is shown for the two approved migrated accounts after cutover', () => {
  const gate = account.indexOf("config?.previewTesterProgramme && config?.storageProvider === 'supabase'");
  const start = account.indexOf('Authenticated study write-path test', gate);
  const end = account.indexOf('admin-requests-card', start);
  assert.ok(gate >= 0 && start > gate && end > start);
  const panel = account.slice(gate, end);
  assert.ok(panel.includes("config?.storageProvider === 'supabase'"));
  assert.match(panel, /732da16a-b1df-4260-9f1d-e1af43252522/);
  assert.match(panel, /c2f1e009-cd12-4527-8f90-53fd798110cc/);
  assert.match(panel, /Test Supabase write access/);
  assert.match(panel, /Supabase is the active storage provider/);
  assert.doesNotMatch(panel, /Azure SQL remains the active storage provider/);
});

test('write-path action requires active Supabase and validates the isolated probe lifecycle', () => {
  const start = account.indexOf('const runSupabaseStudyWritePathTest');
  const end = account.indexOf('const runSupabaseStudyReadPathTest', start);
  assert.ok(start >= 0 && end > start);
  const action = account.slice(start, end);
  assert.match(action, /config\?\.storageProvider !== 'supabase'/);
  for (const check of ['inserted', 'updated', 'readBack', 'crossAccountIsolated', 'cleanup']) {
    assert.match(action, new RegExp('result\\.' + check + ' !== true'));
  }
  assert.match(action, /result\.activeStorageProvider !== 'supabase'/);
  assert.match(action, /result\.recordsChanged !== false/);
  assert.match(action, /result\.productionStudyRecordsTouched !== false/);
  assert.match(action, /result\.sermonRecordsTouched !== false/);
});

test('server permits the isolated probe with Supabase active and reports the actual provider', () => {
  const start = server.lastIndexOf("url.pathname === '/api/storage/test-supabase-study-write-path'");
  const end = server.indexOf("url.pathname === '/api/storage/migrate-remaining-ibs-studies'", start);
  assert.ok(start >= 0 && end > start);
  const route = server.slice(start, end);
  assert.match(route, /\['azure_sql', 'supabase'\]\.includes\(previewConfig\.storageProvider\)/);
  assert.match(route, /activeStorageProvider: previewConfig\.storageProvider/);
  assert.match(route, /createSupabaseWriteProbe/);
});
